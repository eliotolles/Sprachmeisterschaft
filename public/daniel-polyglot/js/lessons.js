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

// ---------------------------------------------------------------------------
// Curriculum dataset (phase 2): data/curriculum/{lang}/manifest.json + lazy
// per-level files. The dataset is produced by another workstream, so this
// loader is deliberately schema-tolerant and reports the real load status —
// it never invents counts or topics when files are missing.
// Accepted manifest shapes:
//   { levels: { A1: { file, count?, topics?: [...] }, ... }, topics?: [...] }
//   { levels: [ { level|id, file, count?, topics? } ] }
//   { topics: [...] }  |  { files: { A1: "a1.json" } }
// Accepted level-file shapes: { topics|lessons|items: [...] } | [ ...topics ]
// Topic fields are normalised by normalizeTopic() below.
// ---------------------------------------------------------------------------
const curriculumManifestCache = new Map();
const curriculumFileCache = new Map();

export const CURRICULUM_LEVELS = {
  en: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
  de: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
  zh: ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6', 'HSK7', 'HSK8', 'HSK9'],
};
export const levelLabel = lv => String(lv || '').replace(/^HSK(\d)$/, 'HSK $1');

async function fetchJson(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// Returns { ok, lang, levels: [{level, file, count, topics}], topics, error }
// topics embedded in the manifest are returned already normalised.
export async function loadCurriculumManifest(lang) {
  if (curriculumManifestCache.has(lang)) return curriculumManifestCache.get(lang);
  const promise = (async () => {
    try {
      const raw = await fetchJson(`data/curriculum/${lang}/manifest.json`);
      const levels = [];
      const pushLevel = (level, meta) => {
        if (!level) return;
        const m = typeof meta === 'string' ? { file: meta } : (meta || {});
        levels.push({
          level: String(level),
          file: m.file || m.path || null,
          count: typeof m.count === 'number' ? m.count
            : (Array.isArray(m.topics) ? m.topics.length : null),
          topics: Array.isArray(m.topics) ? m.topics.map(t => normalizeTopic(t, lang, String(level))) : null,
        });
      };
      if (Array.isArray(raw.levels)) raw.levels.forEach(m => pushLevel(m.level || m.id || m.name, m));
      else if (raw.levels && typeof raw.levels === 'object') Object.entries(raw.levels).forEach(([lv, m]) => pushLevel(lv, m));
      if (raw.files && typeof raw.files === 'object' && !Array.isArray(raw.files)) Object.entries(raw.files).forEach(([lv, f]) => pushLevel(lv, f));
      if (Array.isArray(raw.files)) {
        // e.g. zh: files: ["curriculum-map.json","hsk1.json",...], perLevel: {"1":{topics:10}}
        for (const f of raw.files) {
          const base = String(f).split('/').pop().replace(/\.json$/i, '');
          const hsk = base.match(/^hsk(\d)$/i), cefr = base.match(/^([abc][12])$/i);
          const level = hsk ? `HSK${hsk[1]}` : cefr ? cefr[1].toUpperCase() : null;
          if (!level) continue;
          const per = raw.perLevel?.[level] || raw.perLevel?.[hsk?.[1]] || raw.perLevel?.[level.toLowerCase()];
          pushLevel(level, { file: f, count: per?.topics ?? per?.count ?? null });
        }
      }
      const topics = Array.isArray(raw.topics) ? raw.topics.map(t => normalizeTopic(t, lang, t.level)) : [];
      for (const l of levels) {
        if (l.count == null) {
          const per = raw.perLevel?.[l.level] || raw.perLevel?.[l.level.replace(/^HSK/, '')];
          if (typeof per?.topics === 'number') l.count = per.topics;
        }
      }
      // Keep canonical level order, unknown levels appended in manifest order.
      const order = CURRICULUM_LEVELS[lang] || [];
      levels.sort((a, b) => {
        const ia = order.indexOf(a.level), ib = order.indexOf(b.level);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      });
      return { ok: true, lang, raw, levels, topics, error: null };
    } catch (e) {
      return { ok: false, lang, raw: null, levels: [], topics: [], error: e.message || 'không tải được manifest' };
    }
  })();
  curriculumManifestCache.set(lang, promise);
  return promise;
}

// Lazy-load one level file. Returns normalised topics (possibly []).
export async function loadCurriculumLevel(lang, level, manifest) {
  const m = manifest || await loadCurriculumManifest(lang);
  const meta = m.levels.find(l => l.level === level);
  if (meta?.topics) return meta.topics;
  const fromManifest = m.topics.filter(t => !level || t.level === level);
  if (!meta?.file) return fromManifest;
  const url = meta.file.startsWith('data/') || meta.file.startsWith('http')
    ? meta.file : `data/curriculum/${lang}/${meta.file.replace(/^\.?\//, '')}`;
  if (!curriculumFileCache.has(url)) {
    curriculumFileCache.set(url, fetchJson(url).then(raw => {
      const list = Array.isArray(raw) ? raw : (raw.topics || raw.lessons || raw.items || []);
      return list.map(t => normalizeTopic(t, lang, level));
    }).catch(() => null));
  }
  const topics = await curriculumFileCache.get(url);
  return topics || fromManifest;
}

export async function loadAllCurriculumTopics(lang) {
  const m = await loadCurriculumManifest(lang);
  if (!m.ok) return { manifest: m, topics: [] };
  if (!m.levels.length) return { manifest: m, topics: m.topics };
  const groups = await Promise.all(m.levels.map(l => loadCurriculumLevel(lang, l.level, m)));
  const seen = new Set(); const topics = [];
  for (const t of [...groups.flat(), ...m.topics]) {
    if (seen.has(t.id)) continue; seen.add(t.id); topics.push(t);
  }
  return { manifest: m, topics };
}

export async function loadCurriculumTopic(lang, id) {
  const { manifest, topics } = await loadAllCurriculumTopics(lang);
  return { manifest, topic: topics.find(t => t.id === id) || null, topics };
}

// --- Normalisation: any reasonable curriculum topic -> internal lesson shape
const asArray = v => Array.isArray(v) ? v : (v == null ? [] : [v]);
function normVocab(v, lang) {
  if (Array.isArray(v)) return { term: v[0] || '', reading: v[1] || '', pos: v[2] || '', vi: v[3] || '', colloc: v[4] || '', example: v[5] || '', exVi: v[6] || '' };
  const colloc = v.colloc && typeof v.colloc === 'object'
    ? [v.colloc[lang], v.colloc.pinyin && lang === 'zh' ? `(${v.colloc.pinyin})` : '', v.colloc.vi].filter(Boolean).join(' ')
    : (v.colloc || v.collocation || (Array.isArray(v.collocations) ? v.collocations.join(' · ') : ''));
  const example = v.example && typeof v.example === 'object' ? (v.example[lang] || v.example.text || '') : (v.example || v.sentence || '');
  const exVi = (v.example && typeof v.example === 'object' ? v.example.vi : '') || v.exVi || v.exampleVi || '';
  const parallel = lang === 'zh' ? ''
    : [v.en ? `EN: ${v.en}` : '', v.zh ? `中文: ${v.zh}${v.pinyin ? ` (${v.pinyin})` : ''}` : ''].filter(Boolean).join(' · ');
  return {
    term: [v.article, v.term || v.word || v.front || v[lang] || v.text || ''].filter(Boolean).join(' '),
    reading: v.reading || v.phonetic || v.ipa || (lang === 'zh' ? v.pinyin || '' : '')
      || [v.article ? `mạo từ ${v.article}` : '', v.plural ? `số nhiều: ${v.plural}` : ''].filter(Boolean).join(' · '),
    pos: v.pos || v.type || '',
    vi: v.vi || v.meaning || v.translation || v.back || '',
    colloc: [colloc, parallel].filter(Boolean).join(' · '), example, exVi,
  };
}
function normCore(c, lang) {
  if (typeof c === 'string') return { en: lang === 'en' ? c : '', zh: lang === 'zh' ? c : '', pinyin: '', de: lang === 'de' ? c : '', vi: '' };
  return {
    en: c.en || '', zh: c.zh || '', pinyin: c.pinyin || c.reading || '',
    de: c.de || '', vi: c.vi || c.meaning || '',
    // If the dataset only carries the target-language sentence, keep it visible.
    ...(c.text && !c[lang] ? { [lang]: c.text } : {}),
  };
}
function normQuestion(q) {
  const options = asArray(q.options || q.choices);
  let answer = q.answer ?? q.correctIndex ?? q.correct;
  if (typeof answer === 'string') answer = options.indexOf(answer);
  return { q: q.q || q.question || q.prompt || '', options, answer: Number(answer) || 0, explain: q.explain || q.explanation || '' };
}
function normReading(r, lang, fallbackTitle) {
  if (!r) return null;
  if (typeof r === 'string') r = { paragraphs: r.split(/\n{2,}/).filter(Boolean) };
  const paragraphs = asArray(r.paragraphs || r.text || r.body || r[lang] || r.textDe || r.textEn || r.textZh).flatMap(p => String(p).split(/\n{2,}/)).filter(Boolean);
  if (!paragraphs.length) return null;
  return {
    id: r.id || '', title: r.title || r.titleZh || r.titleEn || r.titleDe || r.titleVi || fallbackTitle || 'Bài đọc', lang: r.lang || lang,
    level: r.level || '', paragraphs,
    viSummary: r.viSummary || r.summaryVi || r.summary || r.textVi || '',
    pinyin: r.pinyin || '',
    questions: asArray(r.questions).map(q => q.qVi
      ? { q: q.qVi, options: [], answer: -1, explain: q.aVi || '', open: true }
      : normQuestion(q)).filter(q => q.q),
  };
}

export function normalizeTopic(t, lang, levelHint) {
  t = t || {};
  const id = String(t.id || t.topicId || t.slug || `${lang}-${(t.title || 'topic').toLowerCase().replace(/[^a-z0-9]+/gi, '-')}`);
  const vocab = asArray(t.vocab || t.vocabulary || t.words).map(v => normVocab(v, lang)).filter(v => v.term);
  const core = asArray(t.core || t.coreSentences || t.sentences).map(c => normCore(c, lang));
  const rawTurns = t.conversation || t.dialogue
    || asArray(t.dialogues).flatMap(d => asArray(d.turns).map(turn => ({ ...turn, situation: d.situationVi || d.situation || '' })));
  const conversation = asArray(rawTurns).map(turn => ({
    who: turn.who || turn.speaker || turn.role || '',
    text: turn.text || turn[lang] || turn.line || '',
    vi: turn.vi || turn.meaning || '',
    pinyin: turn.pinyin || '',
  })).filter(x => x.text);
  const grammar = asArray(t.grammar).map(g => typeof g === 'string'
    ? { title: g, rule: '', table: [], pitfall: '' }
    : {
        title: g.title || g.titleVi || g.name || 'Ngữ pháp',
        rule: [g.pattern?.[lang] || g.pattern?.text || (typeof g.pattern === 'string' ? g.pattern : ''),
          g.rule || g.ruleVi || g.explainVi || g.explain || g.explanation || g.description || '',
          g.applyTaskVi || ''].filter(Boolean).join(' — '),
        table: g.example && typeof g.example === 'object'
          ? [[g.example[lang] || '', g.example.vi || '']]
          : asArray(g.table || g.examples).map(r => Array.isArray(r) ? [r[0] || '', r[1] || '']
            : typeof r === 'string' ? [r, ''] : [r.text || r[lang] || r.example || '', r.vi || r.meaning || '']),
        pitfall: g.pitfall || g.commonErrorVi || g.commonError || g.note || '',
      });
  const listeningRaw = Array.isArray(t.listening)
    ? { intro: t.listening[0]?.taskVi || '', videoIds: t.listening.map(x => x.videoId || x.id).filter(Boolean), questions: [] }
    : (t.listening || {});
  const readings = [...asArray(t.readings), ...asArray(t.reading)]
    .map(r => normReading(r, lang, t.title)).filter(Boolean);
  const speakingRaw = t.speaking || {};
  const writingRaw = Array.isArray(t.writing) ? (t.writing[0] || {}) : (t.writing || {});
  const videoIds = [...new Set([...asArray(t.videoIds), ...asArray(listeningRaw.videoIds),
    ...asArray(t.videos).map(v => typeof v === 'string' ? v : v.id), ...(t.videoId ? [t.videoId] : [])].filter(Boolean))];
  const levelRaw = t.level ?? levelHint ?? '';
  const level = lang === 'zh' && /^\d$/.test(String(levelRaw)) ? `HSK${levelRaw}` : String(levelRaw);
  return {
    id, lang, level,
    title: t.title || t.titleZh || t.titleEn || t.titleDe || t.name || id,
    titleVi: t.titleVi || t.viTitle || t.topicVi || '',
    goal: t.goal || t.description || t.summary || asArray(t.outcomes).join(' ') || '',
    minutes: t.minutes || 30,
    videoId: videoIds[0] || null, videoIds,
    topic: t.topic || t.theme || t.titleVi || t.title || '',
    vocab, core, grammar, conversation,
    listening: {
      intro: listeningRaw.intro || listeningRaw.taskVi || listeningRaw.description || 'Nghe video của chủ đề và hội thoại; lần 1 không nhìn chữ, đoán nghĩa từ ngữ cảnh.',
      questions: asArray(listeningRaw.questions).map(normQuestion).filter(q => q.q && q.options.length > 1),
    },
    reading: readings[0] || { title: t.title || 'Bài đọc', paragraphs: [], viSummary: '', questions: [] },
    readings,
    speaking: {
      shadowing: (asArray(speakingRaw.shadowing).length ? asArray(speakingRaw.shadowing) : asArray(t.shadowing))
        .map(x => typeof x === 'string' ? x : (x[lang] || x.line || x.text || '')).filter(Boolean).length
        ? (asArray(speakingRaw.shadowing).length ? asArray(speakingRaw.shadowing) : asArray(t.shadowing))
            .map(x => typeof x === 'string' ? x : (x[lang] || x.line || x.text || '')).filter(Boolean)
        : core.map(c => c[lang]).filter(Boolean).slice(0, 7),
      roleplay: asArray(speakingRaw.roleplay?.length ? speakingRaw.roleplay : t.roleplay)
        .map(r => typeof r === 'string' ? { prompt: r, hint: '' }
          : { prompt: r.prompt || r.scenarioVi || r.scenario || '', hint: r.hint || r.openingZh || r.openingEn || r.openingDe || r.starterDe || r.starterEn || r.starterZh || r.opening || '' }),
    },
    writing: {
      prompt: writingRaw.prompt || writingRaw.promptVi || writingRaw.taskVi || `Viết 5–7 câu dùng từ vựng và câu lõi của chủ đề “${t.titleVi || t.title || id}”.`,
      starter: writingRaw.starter || writingRaw.starterDe || writingRaw.starterEn || writingRaw.starterZh || '',
      checklist: asArray(writingRaw.checklist),
    },
    exercises: asArray(t.exercises || t.practice).map(q => {
      const prompt = [q.q || q.question || q.promptVi || q.prompt || '',
        q.promptZh || q.promptEn || q.promptDe || '',
        q.tokens ? `(${asArray(q.tokens).join(' / ')})` : ''].filter(Boolean).join(' ');
      return asArray(q.options).length > 1
        ? { type: 'mcq', ...normQuestion({ ...q, q: prompt, explain: q.explain || q.explainVi || '' }) }
        : { type: 'fill', q: prompt, answer: String(q.answer ?? ''), explain: q.explain || q.explainVi || '' };
    }).filter(q => q.q),
    spiral: asArray(t.spiral || t.review).map(s => typeof s === 'string'
      ? { from: 'Ôn xoắn ốc', text: s, vi: '', task: 'Nói lại và biến đổi một chi tiết.' }
      : { from: s.from || 'Ôn xoắn ốc', text: s.text || s[lang] || '', vi: s.vi || '', task: s.task || '' }),
    news: asArray(t.news).map(r => normReading(r, lang, 'Báo hôm nay')).filter(Boolean),
    story: t.story || null,
    career: t.career || t.jobPack || null,
    culture: t.culture || null,
    source: 'curriculum',
  };
}

// Readings for the Đọc library: curriculum readings + the starter lesson reading.
export async function loadReadingLibrary(lang) {
  const { manifest, topics } = await loadAllCurriculumTopics(lang);
  const items = [];
  for (const t of topics) {
    for (const r of t.readings) items.push({ ...r, id: r.id || `${t.id}-reading`, lang, level: r.level || t.level, topicId: t.id, topicTitle: t.titleVi || t.title });
    for (const n of t.news) items.push({ ...n, id: n.id || `${t.id}-news`, lang, level: n.level || t.level, topicId: t.id, topicTitle: t.titleVi || t.title, kind: 'news' });
  }
  const starter = LESSONS[lang];
  if (starter?.reading) items.push({
    ...starter.reading, id: `${starter.id}-reading`, lang, level: starter.level,
    topicId: starter.id, topicTitle: starter.titleVi, kind: 'starter',
  });
  return { manifest, items };
}

// Videos for a topic: explicit ids first, else same lang+level, topic-keyword ranked.
export async function loadTopicVideos(lesson, limit = 6) {
  const ids = lesson.videoIds?.length ? lesson.videoIds : (lesson.videoId ? [lesson.videoId] : []);
  const byId = (await Promise.all(ids.map(id => loadVideoById(id)))).filter(Boolean);
  if (byId.length >= limit) return byId.slice(0, limit);
  const level = (CURRICULUM_LEVELS[lesson.lang] || []).includes(lesson.level)
    ? lesson.level : CURRENT_VIDEO_LEVEL[lesson.lang];
  const pool = await loadVideos(lesson.lang, level);
  const words = `${lesson.topic || ''} ${lesson.titleVi || ''} ${lesson.title || ''}`.toLowerCase()
    .split(/[^a-zà-ỹ0-9]+/i).filter(w => w.length > 3);
  const scored = pool.filter(v => !byId.some(b => b.id === v.id))
    .map(v => ({ v, score: words.filter(w => `${v.topic || ''} ${v.title}`.toLowerCase().includes(w)).length }))
    .sort((a, b) => b.score - a.score);
  return [...byId, ...scored.map(s => s.v)].slice(0, limit);
}
