// Local-first state for Daniel PolyGlot. Server sync lives in sync.js (CAS
// records on the existing core gateway); nothing here fakes server data.
// Pure helpers are exported and DOM-guarded so Node tests can import this file.
const KEY = 'daniel-polyglot-v1';
const hasLS = typeof localStorage !== 'undefined';
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const blankLang = () => ({ minutes: 0, exp: 0, lessonsDone: [], skills: { listening: 0, speaking: 0, reading: 0, writing: 0, vocab: 0, grammar: 0 }, days: [] });

export const defaultState = () => ({
  theme: 'dark', lang: 'de', fontScale: 1, hideVi: false, hidePinyin: false,
  // personalization / accessibility (synced in settings record)
  reduceMotion: false, highContrast: false, subtitleScale: 1, dailyMinutes: { en: 20, zh: 20, de: 60 },
  reminderTime: '', hideViLevel: 0,
  profile: { displayName: '', goal: '', targetLevels: { en: '', zh: '', de: 'B1' }, examDates: { en: '', zh: '', de: '' }, weeklyDays: 6, privacy: 'private', onboarded: false },
  progress: { en: blankLang(), zh: blankLang(), de: blankLang() },
  srs: {}, errors: [], goals: { en: '20 phút/ngày', zh: '20 phút/ngày', de: '60 phút/ngày · B1 giữa tháng 1' },
  customItems: [], trash: [], log: [], writing: {}, exerciseResults: {}, lastImportUndo: null, videoProgress: {},
  notes: [], bookmarks: [],
  planner: { events: [], pomodoro: { focusMin: 25, breakMin: 5, sessions: [] }, rescue: [], weeklyReports: [] },
  library: {
    imports: [], inbox: [], jobs: [], travelPacks: [], mnemonics: [],
    campaign: { joined: [], expLog: [] },
    integrations: {}, // key -> {status:'not-connected'|'manual', note, updatedAt}
    profiles: [{ id: 'main', name: 'Hồ sơ chính', role: 'learner' }],
    activeProfileId: 'main',
    community: { displayName: '', shareProgress: false, joinedGroups: [] },
    bugQueue: [],
  },
  syncMeta: { lastSyncAt: null, lastError: null, conflicts: [], guestMergedAt: null, mergeLog: [] },
  updatedAt: null,
});

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
export function normalizeState(raw) {
  const base = defaultState();
  if (!isObj(raw)) return base;
  const out = { ...base, ...raw };
  out.profile = { ...base.profile, ...(isObj(raw.profile) ? raw.profile : {}) };
  out.profile.targetLevels = { ...base.profile.targetLevels, ...(raw.profile?.targetLevels || {}) };
  out.profile.examDates = { ...base.profile.examDates, ...(raw.profile?.examDates || {}) };
  out.dailyMinutes = { ...base.dailyMinutes, ...(isObj(raw.dailyMinutes) ? raw.dailyMinutes : {}) };
  out.goals = { ...base.goals, ...(isObj(raw.goals) ? raw.goals : {}) };
  out.progress = { ...base.progress };
  for (const lang of ['en', 'zh', 'de']) {
    const p = isObj(raw.progress?.[lang]) ? raw.progress[lang] : {};
    out.progress[lang] = { ...blankLang(), ...p, skills: { ...blankLang().skills, ...(p.skills || {}) } };
  }
  out.planner = { ...base.planner, ...(isObj(raw.planner) ? raw.planner : {}) };
  out.planner.pomodoro = { ...base.planner.pomodoro, ...(raw.planner?.pomodoro || {}) };
  out.library = { ...base.library, ...(isObj(raw.library) ? raw.library : {}) };
  out.library.campaign = { ...base.library.campaign, ...(raw.library?.campaign || {}) };
  out.library.community = { ...base.library.community, ...(raw.library?.community || {}) };
  out.syncMeta = { ...base.syncMeta, ...(isObj(raw.syncMeta) ? raw.syncMeta : {}) };
  for (const field of ['errors', 'customItems', 'trash', 'log', 'notes', 'bookmarks']) {
    if (!Array.isArray(out[field])) out[field] = [];
  }
  for (const field of ['srs', 'writing', 'exerciseResults', 'videoProgress']) {
    if (!isObj(out[field])) out[field] = {};
  }
  // Trash auto-purge after 30 days (documented retention).
  const cutoff = Date.now() - 30 * 86400000;
  out.trash = out.trash.filter(it => !it.deletedAt || Date.parse(it.deletedAt) > cutoff);
  return out;
}

let state;
try { state = normalizeState(hasLS ? JSON.parse(localStorage.getItem(KEY)) : null); }
catch { state = defaultState(); }
export const S = () => state;
export function replaceState(next) { state = normalizeState(next); return state; }
export function save() {
  state.updatedAt = new Date().toISOString();
  if (hasLS) { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('localStorage full/blocked', e); } }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('daniel-polyglot-state'));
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
  state.errors.unshift({ id: uid(), lang, q, given, correct, at: new Date().toISOString() });
  state.errors = state.errors.slice(0, 200); save();
}
// --- SRS (simple SM-2-lite, honest local scheduling) ---
export function srsAdd(id, lang, front, back) {
  if (state.srs[id]) return false;
  state.srs[id] = { id, lang, front, back, due: Date.now(), interval: 0, ease: 2.5, reps: 0, lapses: 0, updatedAt: new Date().toISOString() };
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
  c.updatedAt = new Date().toISOString();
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

/* ---------- snapshot / backup / merge (guest merge + restore) ---------- */
export const snapshotOf = (st = state) => ({
  app: 'Daniel PolyGlot', snapshotVersion: 2, exportedAt: new Date().toISOString(),
  state: JSON.parse(JSON.stringify(st)),
});
const unionById = (a = [], b = [], cap = 500) => {
  const seen = new Map();
  for (const item of [...a, ...b]) if (item && typeof item === 'object') seen.set(item.id || JSON.stringify(item), item);
  return [...seen.values()].slice(0, cap);
};
const newer = (a, b) => (String(a?.updatedAt || a?.lastAt || '') >= String(b?.updatedAt || b?.lastAt || '') ? a : b);
// Merge two full states without losing progress: counters take max, sets union,
// cards/records take the newer copy. Used for guest->account merge and restore.
export function mergeStates(localRaw, otherRaw) {
  const a = normalizeState(localRaw), b = normalizeState(otherRaw);
  const out = normalizeState(String(a.updatedAt || '') >= String(b.updatedAt || '') ? a : b);
  for (const lang of ['en', 'zh', 'de']) {
    const pa = a.progress[lang], pb = b.progress[lang];
    out.progress[lang] = {
      minutes: Math.max(pa.minutes, pb.minutes), exp: Math.max(pa.exp, pb.exp),
      lessonsDone: [...new Set([...pa.lessonsDone, ...pb.lessonsDone])],
      days: [...new Set([...pa.days, ...pb.days])].sort(),
      skills: Object.fromEntries(Object.keys(pa.skills).map(k => [k, Math.max(pa.skills[k] || 0, pb.skills[k] || 0)])),
    };
  }
  out.srs = { ...b.srs };
  for (const [id, card] of Object.entries(a.srs)) out.srs[id] = out.srs[id] ? newer(card, out.srs[id]) : card;
  out.videoProgress = { ...b.videoProgress };
  for (const [id, p] of Object.entries(a.videoProgress)) out.videoProgress[id] = out.videoProgress[id] ? newer(p, out.videoProgress[id]) : p;
  out.errors = unionById(a.errors, b.errors, 200).sort((x, y) => String(y.at).localeCompare(String(x.at)));
  out.customItems = unionById(a.customItems, b.customItems, 2000);
  out.trash = unionById(a.trash, b.trash, 500);
  out.notes = unionById(a.notes, b.notes, 500);
  out.bookmarks = unionById(a.bookmarks, b.bookmarks, 500);
  out.log = unionById(a.log, b.log, 200).sort((x, y) => String(y.at).localeCompare(String(x.at)));
  out.writing = { ...b.writing, ...a.writing };
  out.exerciseResults = { ...b.exerciseResults, ...a.exerciseResults };
  out.planner.events = unionById(a.planner.events, b.planner.events, 500);
  out.planner.weeklyReports = unionById(a.planner.weeklyReports, b.planner.weeklyReports, 104);
  out.library.imports = unionById(a.library.imports, b.library.imports, 200);
  out.library.inbox = unionById(a.library.inbox, b.library.inbox, 200);
  out.library.jobs = unionById(a.library.jobs, b.library.jobs, 200);
  out.library.mnemonics = unionById(a.library.mnemonics, b.library.mnemonics, 500);
  out.library.travelPacks = unionById(a.library.travelPacks, b.library.travelPacks, 100);
  out.updatedAt = new Date().toISOString();
  return out;
}

/* ---------- Anki TSV + multi-format import parsing ---------- */
const tsvCell = v => String(v ?? '').replace(/\t/g, ' ').replace(/\r?\n/g, '<br>');
export function ankiTsv(st = state) {
  const lines = ['#separator:tab', '#html:true', '#columns:Front\tBack\tTags'];
  for (const card of Object.values(st.srs)) lines.push([tsvCell(card.front), tsvCell(card.back), `daniel-polyglot ${card.lang || ''}`].join('\t'));
  for (const item of st.customItems) {
    if (Object.values(st.srs).some(c => c.front === item.term)) continue;
    lines.push([tsvCell(item.term), tsvCell([item.reading, item.vi, item.example].filter(Boolean).join(' · ')), `daniel-polyglot ${item.lang || ''}`].join('\t'));
  }
  return lines.join('\n') + '\n';
}
export function parseAnkiTsv(text, defaultLang = 'de') {
  const rows = [], errors = [];
  String(text || '').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim() || line.startsWith('#')) return;
    const cells = line.split('\t');
    if (cells.length < 2) { errors.push(`Dòng ${i + 1}: Anki TSV cần ít nhất Front<TAB>Back.`); return; }
    const tags = cells[2] || '';
    const lang = ['en', 'zh', 'de'].find(l => new RegExp(`(^|\\s)${l}(\\s|$)`).test(tags)) || defaultLang;
    rows.push({ term: cells[0].replace(/<br>/g, ' ').trim(), reading: '', vi: cells[1].replace(/<br>/g, ' · ').trim(), example: '', lang });
  });
  return { rows, errors };
}
// Parse user import text: JSON / CSV / TSV / Anki TSV / SRT / VTT / TXT / MD / HTML.
// Binary formats (PDF/DOCX/XLSX/audio) are reported, never silently mangled.
export function parseImportText(text, filename = '', defaultLang = 'de') {
  const name = filename.toLowerCase();
  if (/\.(pdf|docx|xlsx|mp3|mp4|wav|m4a|png|jpg|jpeg|zip|apkg)$/.test(name)) {
    return { rows: [], errors: [`Định dạng ${name.split('.').pop().toUpperCase()} chưa bóc tách trong trình duyệt (giữ Worker mỏng). Hãy xuất/dán dạng TXT/CSV/TSV/JSON/SRT/VTT, hoặc đưa file vào hộp thư để Winner xử lý ngoài.`], format: 'binary-unsupported' };
  }
  const raw = String(text || '').trim();
  if (!raw) return { rows: [], errors: ['Chưa có dữ liệu.'], format: 'empty' };
  if (/\.srt$/.test(name) || /^\d+\s*\r?\n\d{2}:\d{2}:\d{2},\d{3}\s*-->/.test(raw)) {
    const cues = raw.split(/\r?\n\r?\n/).map(block => block.split(/\r?\n/).filter(l => l && !/^\d+$/.test(l) && !l.includes('-->')).join(' ').trim()).filter(Boolean);
    return { rows: cues.map(cue => ({ term: cue, reading: '', vi: '', example: cue, lang: defaultLang, kind: 'subtitle-cue' })), errors: [], format: 'srt' };
  }
  if (/\.vtt$/.test(name) || raw.startsWith('WEBVTT')) {
    const cues = raw.split(/\r?\n/).filter(l => l.trim() && !l.startsWith('WEBVTT') && !l.includes('-->') && !/^\d+$/.test(l.trim()))
      .map(l => l.replace(/<[^>]+>/g, '').trim()).filter(Boolean);
    return { rows: cues.map(cue => ({ term: cue, reading: '', vi: '', example: cue, lang: defaultLang, kind: 'subtitle-cue' })), errors: [], format: 'vtt' };
  }
  if (raw.startsWith('#separator:') || raw.includes('\t')) {
    const parsed = parseAnkiTsv(raw, defaultLang);
    if (parsed.rows.length) return { ...parsed, format: 'anki-tsv' };
  }
  if (raw.startsWith('[') || raw.startsWith('{')) {
    try {
      const data = JSON.parse(raw);
      if (data?.app === 'Daniel PolyGlot' && data.state) return { rows: [], errors: [], format: 'daniel-backup', backup: data };
      const arr = Array.isArray(data) ? data : data.items;
      if (!Array.isArray(arr)) return { rows: [], errors: ['JSON phải là mảng, {items:[...]} hoặc bản sao lưu Daniel PolyGlot.'], format: 'json' };
      return { rows: arr.map(r => ({ term: r.term || r.head || r.front || '', reading: r.reading || r.pinyin || r.ipa || '', vi: r.vi || r.meaning_vi || r.meaning || r.back || '', example: r.example || '', lang: r.lang || defaultLang })), errors: [], format: 'json' };
    } catch (e) { return { rows: [], errors: ['JSON lỗi: ' + e.message], format: 'json' }; }
  }
  if (/\.html?$/.test(name) || /^</.test(raw)) {
    const textOnly = raw.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, '\n').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    return { rows: textOnly.slice(0, 500).map(line => ({ term: line, reading: '', vi: '', example: '', lang: defaultLang, kind: 'document-line' })), errors: [], format: 'html' };
  }
  const lines = raw.split(/\r?\n/).filter(l => l.trim());
  if (lines.some(l => l.includes(','))) {
    const rows = [], errors = [];
    lines.forEach((line, i) => {
      const cells = line.split(',').map(c => c.trim().replace(/^"|"$/g, ''));
      if (i === 0 && /term|head|từ/i.test(cells[0])) return;
      if (cells.length < 2) { errors.push(`Dòng ${i + 1}: thiếu cột.`); return; }
      rows.push({ term: cells[0], reading: cells[1] || '', vi: cells[2] || '', example: cells[3] || '', lang: cells[4] || defaultLang });
    });
    if (rows.length) return { rows, errors, format: 'csv' };
  }
  // Plain text / markdown: one mined sentence per line.
  return { rows: lines.slice(0, 500).map(line => ({ term: line.replace(/^[-*#>\s]+/, ''), reading: '', vi: '', example: '', lang: defaultLang, kind: 'sentence' })), errors: [], format: 'text' };
}

/* ---------- search / reports / analytics (local, real data) ---------- */
export function searchState(query, st = state) {
  const q = String(query || '').trim().toLowerCase();
  if (q.length < 2) return [];
  const hits = [];
  const push = (kind, title, detail) => { if (`${title} ${detail}`.toLowerCase().includes(q)) hits.push({ kind, title, detail }); };
  for (const item of st.customItems) push('Từ tự thêm', item.term, `${item.reading || ''} ${item.vi || ''} ${item.example || ''}`);
  for (const card of Object.values(st.srs)) push('SRS', card.front, card.back || '');
  for (const note of st.notes) push('Ghi chú', note.title || 'Ghi chú', note.body || '');
  for (const error of st.errors) push('Sổ lỗi', error.q || '', `${error.given || ''} → ${error.correct || ''}`);
  for (const event of st.planner.events) push('Lịch học', event.title || '', `${event.date || ''} ${event.note || ''}`);
  for (const doc of st.library.inbox) push('Hộp thư/giấy tờ', doc.title || '', doc.body || doc.url || '');
  for (const job of st.library.jobs) push('Việc làm', job.title || '', `${job.company || ''} ${job.status || ''} ${job.note || ''}`);
  for (const m of st.library.mnemonics) push('Mẹo nhớ', m.term || '', m.trick || '');
  for (const entry of st.log) push('Nhật ký', entry.text || '', entry.at || '');
  return hits.slice(0, 100);
}
export function difficultyStats(st = state) {
  const byLang = {}, repeated = new Map();
  for (const error of st.errors) {
    byLang[error.lang || '?'] = (byLang[error.lang || '?'] || 0) + 1;
    const key = String(error.q || '').slice(0, 120);
    if (key) repeated.set(key, (repeated.get(key) || 0) + 1);
  }
  return {
    totalErrors: st.errors.length, byLang,
    topRepeated: [...repeated.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([question, count]) => ({ question, count })),
    dueSrs: srsDue().length, lapses: Object.values(st.srs).reduce((sum, c) => sum + (c.lapses || 0), 0),
  };
}
export function weeklyReport(st = state, now = new Date()) {
  const weekAgo = now.getTime() - 7 * 86400000;
  const perLang = {};
  for (const lang of ['en', 'zh', 'de']) {
    const p = st.progress[lang];
    perLang[lang] = { minutesTotal: p.minutes, exp: p.exp, activeDays7d: p.days.filter(d => Date.parse(d) >= weekAgo).length, lessonsDone: p.lessonsDone.length };
  }
  return {
    id: 'week-' + now.toISOString().slice(0, 10), at: now.toISOString(), perLang,
    errors7d: st.errors.filter(e => Date.parse(e.at) >= weekAgo).length,
    pomodoroSessions7d: (st.planner.pomodoro.sessions || []).filter(s => Date.parse(s.at) >= weekAgo).length,
    dueSrs: srsDue().length,
  };
}
export function rescueLesson(st = state) {
  const due = srsDue().slice(0, 10);
  const weak = difficultyStats(st).topRepeated.slice(0, 5);
  return {
    id: uid(), at: new Date().toISOString(), minutes: 10,
    title: 'Bài cứu hộ 10 phút',
    steps: [
      due.length ? `Ôn ${due.length} thẻ SRS đến hạn: ${due.map(c => c.front).slice(0, 5).join(' · ')}` : 'Không có thẻ SRS đến hạn — nghe 3 phút video đúng cấp độ.',
      weak.length ? `Sửa lỗi lặp lại: ${weak.map(w => w.question).join(' · ')}` : 'Viết 3 câu về ngày hôm nay bằng tiếng đích.',
      'Độc thoại 1 phút: kể lại điều vừa ôn, không dừng tra từ.',
    ],
  };
}
