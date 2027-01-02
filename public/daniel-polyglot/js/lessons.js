import { lessonDE } from '../data/de.js';
import { lessonEN } from '../data/en.js';
import { lessonZH } from '../data/zh.js';
export const LANGS = {
  en: { code: 'en', name: 'English', native: 'English', level: 'A1 → C2 · IELTS', tag: 'Giao tiếp đi làm, nền tảng vững', speech: 'en-US' },
  zh: { code: 'zh', name: '中文', native: '中文 · HSK', level: 'HSK 1 → 7–9', tag: 'Chữ Hán + pinyin + audio mẫu', speech: 'zh-CN' },
  de: { code: 'de', name: 'Deutsch', native: 'Deutsch', level: 'A1 → C2 · telc B1/B2', tag: 'Đi làm ở Đức, phỏng vấn, báo cáo sự cố', speech: 'de-DE' },
};
export const LESSONS = { en: lessonEN, zh: lessonZH, de: lessonDE };
export const VIDEO_LEVELS = {
  en: ['A1','A2','B1','B2','C1','C2'],
  de: ['A1','A2','B1','B2','C1','C2'],
  zh: ['HSK1','HSK2','HSK3','HSK4','HSK5','HSK6','HSK7','HSK8','HSK9'],
};
export const CURRENT_VIDEO_LEVEL = { en: 'A1', zh: 'HSK1', de: 'B1' };
let videoManifestCache = null;
const videoFileCache = new Map();
export async function loadVideoManifest() {
  if (videoManifestCache) return videoManifestCache;
  try {
    const r = await fetch('data/videos/manifest.json', { cache: 'force-cache' });
    if (!r.ok) throw new Error('manifest unavailable');
    videoManifestCache = await r.json();
  } catch { videoManifestCache = { version: 2, total: 0, counts: {}, levels: {}, index: {} }; }
  return videoManifestCache;
}
export async function loadVideos(lang, level) {
  const manifest = await loadVideoManifest();
  const levels = level ? [level] : (VIDEO_LEVELS[lang] || []);
  const groups = await Promise.all(levels.map(async lv => {
    const meta = manifest.levels?.[lang]?.[lv];
    if (!meta?.file) return [];
    if (!videoFileCache.has(meta.file)) {
      videoFileCache.set(meta.file, fetch(`data/videos/${meta.file}`, { cache: 'force-cache' })
        .then(r => r.ok ? r.json() : { videos: [] }).then(d => d.videos || []).catch(() => []));
    }
    return videoFileCache.get(meta.file);
  }));
  return groups.flat();
}
export async function loadVideoById(id) {
  const manifest = await loadVideoManifest();
  const loc = manifest.index?.[id];
  if (!loc) return null;
  const [lang, level] = loc;
  return (await loadVideos(lang, level)).find(v => v.id === id) || null;
}
export async function loadRecommendedVideos(limitPerLang = 8) {
  const groups = await Promise.all(Object.entries(CURRENT_VIDEO_LEVEL).map(async ([lang, level]) =>
    (await loadVideos(lang, level)).slice(0, limitPerLang)));
  return groups.flat();
}
// Lesson dictionary for on-screen lookup (all 3 lessons + user custom items added by caller).
export function buildDictionary(customItems = []) {
  const dict = new Map();
  for (const [lang, L] of Object.entries(LESSONS)) {
    for (const v of L.vocab) {
      const keys = [v.term, ...v.term.split(/[/·]/).map(s => s.trim())];
      for (const k of keys) dict.set(k.toLowerCase(), { ...v, lang });
      // German: also index without article
      const bare = v.term.replace(/^(der|die|das)\s+/i, '');
      if (bare !== v.term) dict.set(bare.toLowerCase(), { ...v, lang });
    }
  }
  for (const it of customItems) if (it.term) dict.set(it.term.toLowerCase(), { term: it.term, reading: it.reading || '', pos: it.pos || '', vi: it.vi || '', colloc: it.colloc || '', example: it.example || '', exVi: '', lang: it.lang || 'de' });
  return dict;
}
export function lookup(dict, raw) {
  if (!raw) return null;
  const w = raw.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (!w) return null;
  return dict.get(w.toLowerCase()) || dict.get(w.toLowerCase().replace(/^(der|die|das)\s+/, '')) || null;
}
export function speak(text, lang) {
  if (!('speechSynthesis' in window)) return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = LANGS[lang]?.speech || 'en-US'; u.rate = 0.92;
  const v = speechSynthesis.getVoices().find(v => v.lang?.toLowerCase().startsWith(u.lang.slice(0, 2)));
  if (v) u.voice = v;
  speechSynthesis.speak(u); return true;
}
export const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
