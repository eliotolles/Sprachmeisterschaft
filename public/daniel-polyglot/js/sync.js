import { S, save } from './store.js';
import { api, currentUser } from './api.js';

const KEYS = {
  daniel_polyglot_settings: () => ({ theme: S().theme, lang: S().lang, fontScale: S().fontScale, hideVi: S().hideVi, hidePinyin: S().hidePinyin, goals: S().goals, updatedAt: S().updatedAt }),
  daniel_polyglot_progress_en: () => ({ progress: S().progress.en, srs: Object.fromEntries(Object.entries(S().srs).filter(([, c]) => c.lang === 'en')), errors: S().errors.filter(e => e.lang === 'en'), videoProgress: Object.fromEntries(Object.entries(S().videoProgress || {}).filter(([, p]) => p.lang === 'en')), updatedAt: S().updatedAt }),
  daniel_polyglot_progress_zh: () => ({ progress: S().progress.zh, srs: Object.fromEntries(Object.entries(S().srs).filter(([, c]) => c.lang === 'zh')), errors: S().errors.filter(e => e.lang === 'zh'), videoProgress: Object.fromEntries(Object.entries(S().videoProgress || {}).filter(([, p]) => p.lang === 'zh')), updatedAt: S().updatedAt }),
  daniel_polyglot_progress_de: () => ({ progress: S().progress.de, srs: Object.fromEntries(Object.entries(S().srs).filter(([, c]) => c.lang === 'de')), errors: S().errors.filter(e => e.lang === 'de'), videoProgress: Object.fromEntries(Object.entries(S().videoProgress || {}).filter(([, p]) => p.lang === 'de')), updatedAt: S().updatedAt }),
  daniel_polyglot_data_center: () => ({ customItems: S().customItems, trash: S().trash, log: S().log, writing: S().writing, exerciseResults: S().exerciseResults, updatedAt: S().updatedAt }),
};
const versions = {};
let timer = null;
let applying = false;
let statusEl = null;

function setStatus(text) { if (statusEl) statusEl.textContent = text; }
function applyRecord(key, value) {
  if (!value || typeof value !== 'object') return;
  applying = true;
  try {
    if (key === 'daniel_polyglot_settings') Object.assign(S(), {
      theme: value.theme || S().theme, lang: value.lang || S().lang,
      fontScale: value.fontScale || S().fontScale, hideVi: !!value.hideVi,
      hidePinyin: !!value.hidePinyin, goals: { ...S().goals, ...(value.goals || {}) },
    });
    const lang = key.endsWith('_en') ? 'en' : key.endsWith('_zh') ? 'zh' : key.endsWith('_de') ? 'de' : null;
    if (lang) {
      if (value.progress) S().progress[lang] = value.progress;
      Object.assign(S().srs, value.srs || {});
      S().errors = [...(value.errors || []), ...S().errors.filter(e => e.lang !== lang)].slice(0, 100);
      S().videoProgress = { ...(S().videoProgress || {}), ...(value.videoProgress || {}) };
    }
    if (key === 'daniel_polyglot_data_center') {
      S().customItems = value.customItems || [];
      S().trash = value.trash || [];
      S().log = value.log || [];
      S().writing = value.writing || {};
      S().exerciseResults = value.exerciseResults || {};
    }
    localStorage.setItem('daniel-polyglot-v1', JSON.stringify(S()));
  } finally { applying = false; }
}

export async function syncPull() {
  if (!currentUser) return false;
  try {
    const data = await api.getState(Object.keys(KEYS));
    let changed = false;
    for (const [key, record] of Object.entries(data.records || {})) {
      versions[key] = record.version;
      const serverAt = record.value?.updatedAt || '';
      if (!S().updatedAt || serverAt > S().updatedAt) { applyRecord(key, record.value); changed = true; }
    }
    setStatus(changed ? 'Đã đồng bộ dữ liệu mới từ tài khoản.' : 'Dữ liệu tài khoản đã đồng bộ.');
    return changed;
  } catch (e) {
    setStatus(`Chưa đồng bộ được: ${e.message}`);
    return false;
  }
}

export async function syncPush() {
  if (!currentUser || applying) return;
  try {
    for (const [key, makeValue] of Object.entries(KEYS)) {
      try {
        const result = await api.putState(key, makeValue(), versions[key] || 0);
        versions[key] = result.version;
      } catch (e) {
        if (e.status !== 409) throw e;
        const latest = await api.getState([key]);
        const record = latest.records?.[key];
        if (record) {
          versions[key] = record.version;
          if ((record.value?.updatedAt || '') > (S().updatedAt || '')) applyRecord(key, record.value);
          else {
            const retry = await api.putState(key, makeValue(), record.version);
            versions[key] = retry.version;
          }
        }
      }
    }
    setStatus('Đã lưu tiến độ/dữ liệu vào tài khoản.');
  } catch (e) {
    setStatus(`Chưa lưu được lên tài khoản: ${e.message} Dữ liệu local vẫn còn.`);
  }
}

export function initSync(el) {
  statusEl = el;
  window.addEventListener('daniel-polyglot-state', () => {
    if (!currentUser || applying) return;
    clearTimeout(timer);
    timer = setTimeout(syncPush, 2500);
  });
  window.addEventListener('online', () => { syncPull().then(() => syncPush()); });
}
