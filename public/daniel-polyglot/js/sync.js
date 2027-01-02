// Server sync for Daniel PolyGlot on the existing core CAS state route.
// Records: profile/settings/progress x3/data-centre/planner/library.
// Offline queue + per-key dirty hashing + merge-on-conflict (never blind
// overwrite): counters take max, collections union by id, cards take newer.
import { S, save, normalizeState } from './store.js';
import { api, currentUser } from './api.js';

const langSlice = lang => ({
  progress: S().progress[lang],
  srs: Object.fromEntries(Object.entries(S().srs).filter(([, c]) => c.lang === lang)),
  errors: S().errors.filter(e => e.lang === lang),
  videoProgress: Object.fromEntries(Object.entries(S().videoProgress || {}).filter(([, p]) => p.lang === lang || !p.lang)),
  updatedAt: S().updatedAt,
});
export const SYNC_KEYS = {
  daniel_polyglot_profile: () => ({ profile: S().profile, goals: S().goals, updatedAt: S().updatedAt }),
  daniel_polyglot_settings: () => ({
    theme: S().theme, lang: S().lang, fontScale: S().fontScale, hideVi: S().hideVi, hidePinyin: S().hidePinyin,
    reduceMotion: S().reduceMotion, highContrast: S().highContrast, subtitleScale: S().subtitleScale,
    dailyMinutes: S().dailyMinutes, reminderTime: S().reminderTime, hideViLevel: S().hideViLevel,
    goals: S().goals, updatedAt: S().updatedAt,
  }),
  daniel_polyglot_progress_en: () => langSlice('en'),
  daniel_polyglot_progress_zh: () => langSlice('zh'),
  daniel_polyglot_progress_de: () => langSlice('de'),
  daniel_polyglot_data_center: () => ({
    customItems: S().customItems, trash: S().trash, log: S().log, writing: S().writing,
    exerciseResults: S().exerciseResults, notes: S().notes, bookmarks: S().bookmarks, updatedAt: S().updatedAt,
  }),
  daniel_polyglot_planner: () => ({ planner: S().planner, updatedAt: S().updatedAt }),
  daniel_polyglot_library: () => ({ library: S().library, skills: readSkills(), updatedAt: S().updatedAt }),
};

const SKILLS_KEY = 'daniel-polyglot-skills-v2';
const readSkills = () => { try { return JSON.parse(localStorage.getItem(SKILLS_KEY)) || null; } catch { return null; } };
const QUEUE_KEY = 'daniel-polyglot-sync-queue';
const versions = {};
const sentHash = {};
let timer = null, applying = false, statusEl = null, pushing = false;
let queue = [];
try { queue = JSON.parse(localStorage.getItem(QUEUE_KEY)) || []; } catch { queue = []; }
const persistQueue = () => { try { localStorage.setItem(QUEUE_KEY, JSON.stringify(queue)); } catch { /* private mode */ } };
const hashOf = value => {
  const text = JSON.stringify(value);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h + ':' + text.length;
};
function setStatus(text) {
  if (!statusEl) return;
  statusEl.textContent = currentUser ? `${currentUser.name} · ${currentUser.role} — ${text}` : text;
}
export const syncStatus = () => ({
  loggedIn: !!currentUser, queued: [...queue], versions: { ...versions },
  lastSyncAt: S().syncMeta?.lastSyncAt || null, lastError: S().syncMeta?.lastError || null,
  conflicts: S().syncMeta?.conflicts || [],
});

const unionById = (a = [], b = [], cap = 500) => {
  const seen = new Map();
  for (const item of [...a, ...b]) if (item && typeof item === 'object') seen.set(item.id || JSON.stringify(item), item);
  return [...seen.values()].slice(0, cap);
};
const newerCard = (a, b) => (String(a?.updatedAt || a?.lastAt || '') >= String(b?.updatedAt || b?.lastAt || '') ? a : b);

// Merge one server record into local state; returns true if local changed.
export function applyRecord(key, value) {
  if (!value || typeof value !== 'object') return false;
  const before = JSON.stringify(S());
  applying = true;
  try {
    if (key === 'daniel_polyglot_profile') {
      S().profile = { ...S().profile, ...(value.profile || {}) };
      S().goals = { ...S().goals, ...(value.goals || {}) };
    }
    if (key === 'daniel_polyglot_settings') {
      const localNewer = String(S().updatedAt || '') > String(value.updatedAt || '');
      if (!localNewer) Object.assign(S(), {
        theme: value.theme || S().theme, lang: value.lang || S().lang,
        fontScale: value.fontScale || S().fontScale, hideVi: !!value.hideVi, hidePinyin: !!value.hidePinyin,
        reduceMotion: !!value.reduceMotion, highContrast: !!value.highContrast,
        subtitleScale: value.subtitleScale || S().subtitleScale,
        dailyMinutes: { ...S().dailyMinutes, ...(value.dailyMinutes || {}) },
        reminderTime: value.reminderTime ?? S().reminderTime, hideViLevel: value.hideViLevel ?? S().hideViLevel,
      });
      S().goals = { ...S().goals, ...(value.goals || {}) };
    }
    const lang = key.endsWith('_en') ? 'en' : key.endsWith('_zh') ? 'zh' : key.endsWith('_de') ? 'de' : null;
    if (lang && value.progress) {
      const local = S().progress[lang], remote = value.progress;
      S().progress[lang] = {
        minutes: Math.max(local.minutes || 0, remote.minutes || 0),
        exp: Math.max(local.exp || 0, remote.exp || 0),
        lessonsDone: [...new Set([...(local.lessonsDone || []), ...(remote.lessonsDone || [])])],
        days: [...new Set([...(local.days || []), ...(remote.days || [])])].sort(),
        skills: Object.fromEntries(Object.keys(local.skills).map(k => [k, Math.max(local.skills[k] || 0, remote.skills?.[k] || 0)])),
      };
      for (const [id, card] of Object.entries(value.srs || {})) S().srs[id] = S().srs[id] ? newerCard(S().srs[id], card) : card;
      S().errors = unionById(S().errors, value.errors || [], 200).sort((x, y) => String(y.at).localeCompare(String(x.at)));
      for (const [id, p] of Object.entries(value.videoProgress || {})) {
        S().videoProgress[id] = S().videoProgress[id] ? newerCard(S().videoProgress[id], p) : p;
      }
    }
    if (key === 'daniel_polyglot_data_center') {
      S().customItems = unionById(S().customItems, value.customItems || [], 2000);
      S().trash = unionById(S().trash, value.trash || [], 500);
      S().notes = unionById(S().notes, value.notes || [], 500);
      S().bookmarks = unionById(S().bookmarks, value.bookmarks || [], 500);
      S().log = unionById(S().log, value.log || [], 200).sort((x, y) => String(y.at).localeCompare(String(x.at)));
      S().writing = { ...(value.writing || {}), ...S().writing };
      S().exerciseResults = { ...(value.exerciseResults || {}), ...S().exerciseResults };
    }
    if (key === 'daniel_polyglot_planner' && value.planner) {
      S().planner.events = unionById(S().planner.events, value.planner.events || [], 500);
      S().planner.weeklyReports = unionById(S().planner.weeklyReports, value.planner.weeklyReports || [], 104);
      S().planner.rescue = unionById(S().planner.rescue, value.planner.rescue || [], 50);
      if (String(value.updatedAt || '') > String(S().updatedAt || '')) {
        S().planner.pomodoro = { ...S().planner.pomodoro, ...(value.planner.pomodoro || {}) };
      }
    }
    if (key === 'daniel_polyglot_library' && value.library) {
      const local = S().library, remote = value.library;
      for (const field of ['imports', 'inbox', 'jobs', 'travelPacks', 'mnemonics', 'bugQueue']) {
        local[field] = unionById(local[field], remote[field] || [], 500);
      }
      local.profiles = unionById(local.profiles, remote.profiles || [], 20);
      if (String(value.updatedAt || '') > String(S().updatedAt || '')) {
        local.integrations = { ...local.integrations, ...(remote.integrations || {}) };
        local.community = { ...local.community, ...(remote.community || {}) };
        local.campaign = remote.campaign || local.campaign;
        local.activeProfileId = remote.activeProfileId || local.activeProfileId;
      }
      if (value.skills && String(value.updatedAt || '') >= String(S().updatedAt || '')) {
        try { localStorage.setItem(SKILLS_KEY, JSON.stringify(value.skills)); } catch { /* ignore */ }
      }
    }
    const normalized = normalizeState(S());
    Object.assign(S(), normalized);
    try { localStorage.setItem('daniel-polyglot-v1', JSON.stringify(S())); } catch { /* ignore */ }
  } finally { applying = false; }
  return JSON.stringify(S()) !== before;
}

const localHasData = () => S().customItems.length || Object.keys(S().srs).length || S().errors.length ||
  ['en', 'zh', 'de'].some(lang => S().progress[lang].minutes > 0);

export async function syncPull() {
  if (!currentUser) return false;
  try {
    const data = await api.getState(Object.keys(SYNC_KEYS));
    const records = data.records || {};
    let changed = false;
    for (const [key, record] of Object.entries(records)) {
      versions[key] = record.version;
      if (applyRecord(key, record.value)) changed = true;
    }
    // Guest -> account merge: first login with local guest data and an empty
    // (or partial) server account pushes the merged state up, with a log.
    if (localHasData() && !S().syncMeta.guestMergedAt) {
      S().syncMeta.guestMergedAt = new Date().toISOString();
      S().syncMeta.mergeLog = [`Gộp dữ liệu khách vào tài khoản ${currentUser.email} lúc ${S().syncMeta.guestMergedAt} (server có ${Object.keys(records).length}/8 bản ghi).`, ...(S().syncMeta.mergeLog || [])].slice(0, 20);
      queue = Object.keys(SYNC_KEYS); persistQueue();
      changed = true;
    }
    S().syncMeta.lastSyncAt = new Date().toISOString();
    S().syncMeta.lastError = null;
    setStatus(changed ? 'đã đồng bộ dữ liệu từ tài khoản.' : 'dữ liệu tài khoản đã đồng bộ.');
    return changed;
  } catch (e) {
    S().syncMeta.lastError = e.message;
    setStatus(`chưa đồng bộ được: ${e.message}`);
    return false;
  }
}

export async function syncPush(force = false) {
  if (!currentUser || applying || pushing) return false;
  pushing = true;
  try {
    const keys = force || !queue.length ? Object.keys(SYNC_KEYS) : [...new Set(queue)];
    for (const key of keys) {
      const value = SYNC_KEYS[key]();
      const hash = hashOf({ ...value, updatedAt: null });
      if (!force && sentHash[key] === hash && versions[key]) { queue = queue.filter(k => k !== key); continue; }
      try {
        const result = await api.putState(key, value, versions[key] || 0);
        versions[key] = result.version; sentHash[key] = hash;
        queue = queue.filter(k => k !== key);
      } catch (e) {
        if (e.status !== 409) throw e;
        // CAS conflict: merge server record locally, then retry once.
        const latest = await api.getState([key]);
        const record = latest.records?.[key];
        S().syncMeta.conflicts = [{ key, at: new Date().toISOString(), resolution: 'merge-then-retry' }, ...(S().syncMeta.conflicts || [])].slice(0, 20);
        if (record) {
          versions[key] = record.version;
          applyRecord(key, record.value);
          const retryValue = SYNC_KEYS[key]();
          const retry = await api.putState(key, retryValue, record.version);
          versions[key] = retry.version;
          sentHash[key] = hashOf({ ...retryValue, updatedAt: null });
          queue = queue.filter(k => k !== key);
        }
      }
    }
    persistQueue();
    S().syncMeta.lastSyncAt = new Date().toISOString();
    S().syncMeta.lastError = null;
    setStatus(queue.length ? `còn ${queue.length} mục chờ đồng bộ.` : 'đã lưu tiến độ/dữ liệu vào tài khoản.');
    return true;
  } catch (e) {
    queue = [...new Set([...queue, ...Object.keys(SYNC_KEYS)])];
    persistQueue();
    S().syncMeta.lastError = e.message;
    setStatus(`chưa lưu được lên tài khoản: ${e.message} Dữ liệu local + hàng đợi offline vẫn còn.`);
    return false;
  } finally { pushing = false; }
}

export async function syncNow() {
  const pulled = await syncPull();
  const pushed = await syncPush(true);
  return { pulled, pushed, status: syncStatus() };
}

export function initSync(el) {
  statusEl = el;
  window.addEventListener('daniel-polyglot-state', () => {
    if (applying) return;
    queue = [...new Set([...queue, ...Object.keys(SYNC_KEYS)])];
    persistQueue();
    if (!currentUser) return;
    clearTimeout(timer);
    timer = setTimeout(() => syncPush(), 2500);
  });
  window.addEventListener('online', () => { syncPull().then(() => syncPush()); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && currentUser && queue.length) syncPush();
  });
}
