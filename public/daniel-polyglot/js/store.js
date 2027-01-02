// Local-first state. Server sync is a later phase; nothing here fakes server data.
const KEY = 'daniel-polyglot-v1';
const blankLang = () => ({ minutes: 0, exp: 0, lessonsDone: [], skills: { listening: 0, speaking: 0, reading: 0, writing: 0, vocab: 0, grammar: 0 }, days: [] });
export const defaultState = () => ({
  theme: 'dark', lang: 'de', fontScale: 1, hideVi: false, hidePinyin: false,
  progress: { en: blankLang(), zh: blankLang(), de: blankLang() },
  srs: {}, errors: [], goals: { en: '20 phút/ngày', zh: '20 phút/ngày', de: '60 phút/ngày · B1 giữa tháng 1' },
  customItems: [], trash: [], log: [], writing: {}, exerciseResults: {}, lastImportUndo: null, videoProgress: {},
});
let state;
try { state = { ...defaultState(), ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; }
catch { state = defaultState(); }
export const S = () => state;
export function save() {
  state.updatedAt = new Date().toISOString();
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('localStorage full/blocked', e); }
  window.dispatchEvent(new CustomEvent('daniel-polyglot-state'));
}
export function logAction(text) { state.log.unshift({ at: new Date().toISOString(), text }); state.log = state.log.slice(0, 200); }
export function addMinutes(lang, min, skill) {
  const p = state.progress[lang]; if (!p) return;
  p.minutes += min; p.exp += min * 2;
  if (skill && p.skills[skill] !== undefined) p.skills[skill] = Math.min(100, p.skills[skill] + Math.round(min / 2));
  const today = new Date().toISOString().slice(0, 10);
  if (!p.days.includes(today)) p.days.push(today);
  save();
}
export function recordError(lang, q, given, correct) {
  state.errors.unshift({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), lang, q, given, correct, at: new Date().toISOString() });
  state.errors = state.errors.slice(0, 100); save();
}
// --- SRS (simple SM-2-lite, honest local scheduling) ---
export function srsAdd(id, lang, front, back) {
  if (state.srs[id]) return false;
  state.srs[id] = { id, lang, front, back, due: Date.now(), interval: 0, ease: 2.5, reps: 0, lapses: 0 };
  save(); return true;
}
export function srsDue(lang) {
  const now = Date.now();
  return Object.values(state.srs).filter(c => (!lang || c.lang === lang) && c.due <= now).sort((a, b) => a.due - b.due);
}
export function srsGrade(id, grade) { // 0 again, 1 hard, 2 good, 3 easy
  const c = state.srs[id]; if (!c) return;
  const day = 86400000;
  if (grade === 0) { c.lapses++; c.interval = 0; c.due = Date.now() + 10 * 60000; c.ease = Math.max(1.3, c.ease - 0.2); }
  else {
    c.reps++;
    const base = c.interval === 0 ? 1 : c.interval;
    c.interval = Math.max(1, Math.round(base * (grade === 1 ? 1.2 : grade === 2 ? c.ease : c.ease * 1.4)));
    if (grade === 3) c.ease = Math.min(2.8, c.ease + 0.1);
    c.due = Date.now() + c.interval * day;
  }
  save();
}
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function toast(msg, undoFn) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(msg)}</span>` + (undoFn ? '<button class="btn small ghost" type="button">Hoàn tác</button>' : '');
  if (undoFn) el.querySelector('button').onclick = () => { undoFn(); el.remove(); };
  document.body.append(el); setTimeout(() => el.remove(), 7000);
}

export function saveVideoProgress(id, patch) {
  if (!state.videoProgress) state.videoProgress = {};
  const prev = state.videoProgress[id] || { seconds: 0, duration: 0, completed: false, bookmarks: [], mined: [] };
  state.videoProgress[id] = { ...prev, ...patch, lastAt: new Date().toISOString() };
  save();
  return state.videoProgress[id];
}
export function videoProgress(id) { return state.videoProgress?.[id] || null; }
