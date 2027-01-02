// Học cốt lõi (phase 2): placement, chia phút, SRS 4 kỹ năng, sổ lỗi,
// thử thách/EXP/chuỗi, báo 3 cấp, truyện tương tác, phòng phỏng vấn, thi thử,
// phát âm (ghi âm + waveform + so khớp transcript), studio viết, mô phỏng,
// văn hoá/register, gói nghề nghiệp.
// State that the shared store has no fields for lives in localStorage key
// "daniel-polyglot-skills-v2" — coordinator: please add this key to sync.
import { S, esc, save, addMinutes, recordError, srsAdd, srsDue, srsGrade, toast } from '../store.js';
import { LANGS, LESSONS, CURRENT_VIDEO_LEVEL, CURRICULUM_LEVELS, levelLabel, speak, loadAllCurriculumTopics, loadReadingLibrary } from '../lessons.js';

const KEY = 'daniel-polyglot-skills-v2';
const blank = () => ({
  placement: {}, split: { de: 60, en: 45, zh: 45 }, skillSrs: {},
  challenges: {}, pronunciation: [], mock: [], interview: {}, story: {},
  newsRead: {}, careerDone: {}, cultureDone: {}, writingStudio: {},
  importedReadings: [], importedVideos: [], errorNotes: [], simulation: {},
});
let cache = null;
export function skillsState() {
  if (!cache) {
    try { cache = { ...blank(), ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; }
    catch { cache = blank(); }
  }
  return cache;
}
export function saveSkills() {
  try { localStorage.setItem(KEY, JSON.stringify(skillsState())); } catch (e) { console.warn('skills localStorage', e); }
}
export function placementSuggestion(lang) {
  const p = skillsState().placement[lang];
  if (p?.level) return p.level;
  return CURRENT_VIDEO_LEVEL[lang];
}
export const SKILL_NAMES = { listening: 'Nghe', speaking: 'Nói', reading: 'Đọc', writing: 'Viết', vocab: 'Từ vựng', grammar: 'Ngữ pháp' };

export function streakDays() {
  const days = new Set(Object.values(S().progress).flatMap(p => p.days || []));
  let streak = 0; const d = new Date();
  if (!days.has(d.toISOString().slice(0, 10))) d.setDate(d.getDate() - 1);
  while (days.has(d.toISOString().slice(0, 10))) { streak++; d.setDate(d.getDate() - 1); }
  return streak;
}

// --- Recorder + waveform + optional SpeechRecognition transcript match ------
export function recorderHtml(prefix, target) {
  return `<div class="recorder" data-recorder="${prefix}">
    <p class="small muted">Câu mẫu: <strong class="rec-target">${esc(target || '')}</strong>
      <button class="btn small ghost" type="button" data-rec-speak>▶ Nghe mẫu</button></p>
    <canvas class="wave" width="640" height="72" aria-label="Sóng âm khi ghi"></canvas>
    <p><button class="btn small" type="button" data-rec-start>● Ghi âm</button>
    <button class="btn small ghost" type="button" data-rec-stop disabled>Dừng</button>
    <span class="muted small" data-rec-status role="status"></span></p>
    <audio controls hidden data-rec-audio></audio>
    <p class="small" data-rec-result></p>
    <p class="small muted">Chấm phát âm: nếu trình duyệt có nhận dạng giọng nói (SpeechRecognition), app so khớp
    transcript với câu mẫu để ước lượng độ trùng từ — đây không phải chấm âm vị chuyên nghiệp.
    Không có nhận dạng thì anh nghe lại bản ghi và tự so với mẫu.</p></div>`;
}
const normWords = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
export function transcriptScore(target, heard) {
  const t = normWords(target), h = new Set(normWords(heard));
  if (!t.length) return 0;
  return Math.round(100 * t.filter(w => h.has(w)).length / t.length);
}
export function bindRecorder(root, prefix, { lang, target, onResult } = {}) {
  const box = root.querySelector(`[data-recorder="${prefix}"]`);
  if (!box) return;
  const status = box.querySelector('[data-rec-status]');
  const result = box.querySelector('[data-rec-result]');
  const audio = box.querySelector('[data-rec-audio]');
  const canvas = box.querySelector('.wave');
  const getTarget = () => (typeof target === 'function' ? target() : target) || box.querySelector('.rec-target')?.textContent || '';
  box.querySelector('[data-rec-speak]').onclick = () => speak(getTarget(), lang);
  let rec = null, chunks = [], stream = null, raf = 0, audioCtx = null, recognition = null, transcript = '';
  const stopWave = () => { cancelAnimationFrame(raf); audioCtx?.close().catch(() => {}); audioCtx = null; };
  box.querySelector('[data-rec-start]').onclick = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      status.textContent = 'Trình duyệt này không hỗ trợ ghi âm (cần HTTPS + MediaRecorder).'; return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch { status.textContent = 'Không truy cập được micro (bị từ chối quyền hoặc không có thiết bị).'; return; }
    chunks = []; transcript = '';
    rec = new MediaRecorder(stream);
    rec.ondataavailable = e => chunks.push(e.data);
    rec.onstop = () => {
      audio.src = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType }));
      audio.hidden = false;
      stream.getTracks().forEach(t => t.stop()); stopWave();
      const tgt = getTarget();
      if (transcript) {
        const score = transcriptScore(tgt, transcript);
        result.innerHTML = `Máy nghe được: <em>${esc(transcript)}</em><br>Độ trùng từ với câu mẫu: <strong>${score}%</strong> (ước lượng, không phải điểm phát âm chính thức).`;
        onResult?.({ target: tgt, transcript, score });
      } else {
        result.textContent = 'Đã ghi xong — bấm phát để tự so với mẫu. (Không có transcript: trình duyệt không hỗ trợ nhận dạng hoặc chưa nghe rõ.)';
        onResult?.({ target: tgt, transcript: '', score: null });
      }
      status.textContent = 'Đã ghi xong.';
      box.querySelector('[data-rec-stop]').disabled = true;
    };
    // waveform
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const analyser = audioCtx.createAnalyser(); analyser.fftSize = 512;
      audioCtx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const ctx2d = canvas.getContext('2d');
      const draw = () => {
        analyser.getByteTimeDomainData(data);
        ctx2d.clearRect(0, 0, canvas.width, canvas.height);
        ctx2d.strokeStyle = getComputedStyle(document.body).getPropertyValue('--accent') || '#c9a86a';
        ctx2d.lineWidth = 2; ctx2d.beginPath();
        data.forEach((v, i) => { const x = i / data.length * canvas.width, y = v / 255 * canvas.height; i ? ctx2d.lineTo(x, y) : ctx2d.moveTo(x, y); });
        ctx2d.stroke(); raf = requestAnimationFrame(draw);
      };
      draw();
    } catch { /* waveform is best-effort */ }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) {
      try {
        recognition = new SR();
        recognition.lang = LANGS[lang]?.speech || 'en-US';
        recognition.interimResults = false;
        recognition.onresult = e => { transcript = [...e.results].map(r => r[0].transcript).join(' '); };
        recognition.onerror = () => {};
        recognition.start();
      } catch { recognition = null; }
    }
    rec.start();
    status.textContent = SR ? 'Đang ghi + nhận dạng giọng nói…' : 'Đang ghi… (trình duyệt không có nhận dạng giọng nói)';
    box.querySelector('[data-rec-stop]').disabled = false;
  };
  box.querySelector('[data-rec-stop]').onclick = () => { try { recognition?.stop(); } catch {} rec?.stop(); };
}

// --- Question banks from starter lessons (+ curriculum when present) -------
function shuffle(a) { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; }
function vocabQuestions(L, lang, n = 4) {
  return shuffle(L.vocab).slice(0, n).map(v => {
    const others = shuffle(L.vocab.filter(x => x !== v)).slice(0, 3).map(x => x.vi);
    const options = shuffle([v.vi, ...others]);
    return { q: `“${v.term}” nghĩa là gì?`, options, answer: options.indexOf(v.vi), explain: `${v.term} = ${v.vi}. ${v.example}`, skill: 'vocab' };
  });
}
export function questionBank(lang, topics = []) {
  const L = LESSONS[lang];
  const bank = [
    ...vocabQuestions(L, lang, 5),
    ...L.exercises.filter(q => q.type === 'mcq').map(q => ({ ...q, skill: 'grammar' })),
    ...L.listening.questions.map(q => ({ ...q, skill: 'listening' })),
    ...L.reading.questions.map(q => ({ ...q, skill: 'reading' })),
  ];
  for (const t of topics) {
    bank.push(...vocabQuestions(t, lang, 2));
    bank.push(...t.exercises.filter(q => q.type === 'mcq').map(q => ({ ...q, skill: 'grammar' })));
    bank.push(...t.listening.questions.map(q => ({ ...q, skill: 'listening' })));
    bank.push(...t.reading.questions.map(q => ({ ...q, skill: 'reading' })));
  }
  return bank;
}
function quizBlock(items, prefix) {
  return items.map((q, i) => `<fieldset class="card" data-q="${prefix}-${i}" style="margin:.8rem 0">
    <legend><strong>${i + 1}.</strong> <span class="badge">${esc(SKILL_NAMES[q.skill] || q.skill || '')}</span> ${esc(q.q)}</legend>
    ${q.options.map((o, j) => `<label style="display:flex;gap:.5rem;align-items:center"><input type="radio" name="${prefix}-${i}" value="${j}" style="width:auto"> ${esc(o)}</label>`).join('')}
    <p class="small" data-feedback role="status"></p></fieldset>`).join('');
}
function gradeQuiz(el, items, prefix, lang) {
  let right = 0; const perSkill = {};
  items.forEach((q, i) => {
    const fs = el.querySelector(`[data-q="${prefix}-${i}"]`); if (!fs) return;
    const picked = fs.querySelector('input:checked');
    const fb = fs.querySelector('[data-feedback]');
    perSkill[q.skill] = perSkill[q.skill] || { right: 0, total: 0 }; perSkill[q.skill].total++;
    if (!picked) { fb.innerHTML = '<span class="bad">Chưa chọn.</span>'; return; }
    const ok = Number(picked.value) === q.answer;
    if (ok) { right++; perSkill[q.skill].right++; }
    else recordError(lang, q.q, q.options[Number(picked.value)], q.options[q.answer]);
    fb.innerHTML = ok ? `<span class="ok">Đúng.</span> ${esc(q.explain || '')}` : `<span class="bad">Đáp án: ${esc(q.options[q.answer])}.</span> ${esc(q.explain || '')}`;
  });
  return { right, total: items.length, perSkill };
}
const langChips = current => `<div class="chiprow" role="group" aria-label="Ngôn ngữ">${Object.values(LANGS).map(l =>
  `<button class="chip" type="button" data-skill-lang="${l.code}" aria-pressed="${l.code === current}">${esc(l.native)}</button>`).join('')}</div>`;

const SECTIONS = [
  ['overview', 'Tổng quan'], ['placement', 'Kiểm tra xếp cấp'], ['split', 'Chia phút'],
  ['srs', 'SRS 4 kỹ năng'], ['errors', 'Sổ lỗi'], ['challenges', 'Thử thách'],
  ['news', 'Báo hằng ngày'], ['story', 'Truyện tương tác'], ['interview', 'Phòng phỏng vấn'],
  ['mock', 'Thi thử'], ['pronunciation', 'Phát âm'], ['writing', 'Studio viết'],
  ['simulation', 'Mô phỏng'], ['culture', 'Văn hoá / register'], ['career', 'Gói nghề nghiệp'],
];

export function skillsView(section = 'overview') {
  const sec = SECTIONS.some(([id]) => id === section) ? section : 'overview';
  return {
    html: `<section class="hero"><div class="eyebrow">Học cốt lõi</div>
      <h1>Luyện tập &amp; kỹ năng</h1>
      <p>Placement, SRS, sổ lỗi, thi thử, phát âm, viết và mô phỏng — dùng chung tiến độ với bài học, Nghe và Đọc.</p>
      <div class="chiprow" role="group" aria-label="Ẩn hiện hỗ trợ">
        <button class="chip" type="button" data-toggle="hideVi" aria-pressed="${S().hideVi}">${S().hideVi ? 'Hiện tiếng Việt' : 'Ẩn tiếng Việt'}</button>
        <button class="chip" type="button" data-toggle="hidePinyin" aria-pressed="${S().hidePinyin}">${S().hidePinyin ? 'Hiện pinyin' : 'Ẩn pinyin'}</button>
      </div></section>
      <nav class="tabs" aria-label="Mục luyện tập">${SECTIONS.map(([id, name]) =>
        `<a class="tablink" href="#/skills/${id}" aria-current="${id === sec ? 'page' : 'false'}">${name}</a>`).join('')}</nav>
      <div id="skills-body"></div>`,
    bind(el, ctx) {
      el.querySelectorAll('[data-toggle]').forEach(b => b.onclick = () => { S()[b.dataset.toggle] = !S()[b.dataset.toggle]; save(); ctx.rerender(); });
      const body = el.querySelector('#skills-body');
      RENDER[sec](body, ctx);
    },
  };
}

function langPicker(body, initial, onPick) {
  let lang = initial;
  const draw = () => { body.querySelector('[data-lang-slot]').innerHTML = langChips(lang);
    body.querySelectorAll('[data-skill-lang]').forEach(b => b.onclick = () => { lang = b.dataset.skillLang; S().lang = lang; document.body.dataset.lang = lang; save(); draw(); onPick(lang); }); };
  draw(); onPick(lang);
  return () => lang;
}

const RENDER = {
  overview(body) {
    const st = S(), sk = skillsState();
    const totalExp = Object.values(st.progress).reduce((a, p) => a + p.exp, 0);
    const due = srsDue().length;
    body.innerHTML = `<div class="grid2">
      <section class="card"><h2>Hôm nay</h2>
        <p><strong>${totalExp} EXP</strong> · chuỗi <strong>${streakDays()} ngày</strong> · ${due} thẻ SRS đến hạn · ${st.errors.length} lỗi trong sổ</p>
        <p class="muted small">Chia phút hiện tại: Deutsch ${sk.split.de} · English ${sk.split.en} · 中文 ${sk.split.zh} phút/ngày.</p>
        <p><a class="btn small" href="#/learn">Vào Học / lộ trình</a> <a class="btn small ghost" href="#/listen">Nghe bằng video</a>
        <a class="btn small ghost" href="#/read">Đọc</a> <a class="btn small ghost" href="#/skills/srs">Ôn SRS (${due})</a></p></section>
      <section class="card"><h2>Cấp gợi ý từng tiếng</h2>
        ${Object.values(LANGS).map(l => { const p = sk.placement[l.code];
          return `<p><strong>${esc(l.native)}</strong>: ${esc(levelLabel(placementSuggestion(l.code)))}
            <span class="muted small">${p ? `(placement ${new Date(p.at).toLocaleDateString('vi-VN')}, ${p.score}%)` : '(mặc định hiện tại — chưa làm placement)'}</span></p>`; }).join('')}
        <a class="btn small" href="#/skills/placement">Làm kiểm tra xếp cấp</a></section></div>
      <section class="card"><h2>Đi nhanh</h2><div class="chiprow">
        ${SECTIONS.slice(1).map(([id, name]) => `<a class="chip" href="#/skills/${id}" style="text-decoration:none">${name}</a>`).join('')}
      </div></section>`;
  },

  placement(body) {
    body.innerHTML = `<div data-lang-slot></div><div id="pl-area"></div>`;
    langPicker(body, S().lang, lang => {
      const area = body.querySelector('#pl-area');
      area.innerHTML = '<p class="muted">Đang gom câu hỏi từ bài học/curriculum…</p>';
      loadAllCurriculumTopics(lang).then(({ manifest, topics }) => {
        if (!area.isConnected) return;
        const bank = shuffle(questionBank(lang, topics));
        const pick = skill => bank.filter(q => q.skill === skill).slice(0, 3);
        const items = [...pick('vocab'), ...pick('grammar'), ...pick('listening'), ...pick('reading')];
        const L = LESSONS[lang];
        area.innerHTML = `<section class="card"><h2>Kiểm tra xếp cấp ${esc(LANGS[lang].native)}</h2>
          <p class="muted small">Câu hỏi lấy từ ${topics.length ? `${topics.length} chủ đề curriculum + bài starter` : 'bài starter (curriculum chưa có trên máy chủ)'}.
          Kết quả chỉ là gợi ý cấp học, không phải chứng chỉ. Phần Nói/Viết tự đánh giá ở cuối.</p></section>
          ${quizBlock(items, 'pl')}
          <section class="card"><h3>Nói — đọc câu mẫu</h3>${recorderHtml('pl-rec', L.speaking.shadowing[0])}
          <label>Tự đánh giá nói (1–5)<input type="range" min="1" max="5" value="3" id="pl-speak-self"></label>
          <h3>Viết — 2–3 câu</h3><p class="small muted">${esc(L.writing.prompt)}</p>
          <textarea id="pl-write" placeholder="${esc(L.writing.starter)}"></textarea>
          <label>Tự đánh giá viết (1–5)<input type="range" min="1" max="5" value="3" id="pl-write-self"></label>
          <p><button class="btn" type="button" id="pl-submit">Xem gợi ý cấp</button></p>
          <div id="pl-result" role="status"></div></section>`;
        let pronScore = null;
        bindRecorder(area, 'pl-rec', { lang, target: L.speaking.shadowing[0], onResult: r => { pronScore = r.score; } });
        area.querySelector('#pl-submit').onclick = () => {
          const { right, total, perSkill } = gradeQuiz(area, items, 'pl', lang);
          const speakSelf = Number(area.querySelector('#pl-speak-self').value);
          const writeSelf = Number(area.querySelector('#pl-write-self').value);
          const writeWords = area.querySelector('#pl-write').value.trim().split(/\s+/).filter(Boolean).length;
          const quizPct = total ? right / total : 0;
          const selfPct = ((pronScore != null ? pronScore / 100 : speakSelf / 5) + writeSelf / 5) / 2;
          const score = Math.round(100 * (quizPct * 0.75 + selfPct * 0.25));
          const levels = CURRICULUM_LEVELS[lang];
          const curIdx = Math.max(0, levels.indexOf(CURRENT_VIDEO_LEVEL[lang]));
          const idx = score >= 85 ? Math.min(levels.length - 1, curIdx + 1)
            : score >= 55 ? curIdx : Math.max(0, curIdx - 1);
          const level = levels[idx];
          skillsState().placement[lang] = { score, level, perSkill, speakSelf, writeSelf, writeWords, pronScore, at: new Date().toISOString() };
          saveSkills(); addMinutes(lang, 10, 'vocab');
          area.querySelector('#pl-result').innerHTML = `<div class="notice"><strong>Gợi ý: học ở cấp ${esc(levelLabel(level))}</strong>
            (điểm tổng ${score}%, trắc nghiệm ${right}/${total}${pronScore != null ? `, trùng từ phát âm ${pronScore}%` : ''}).
            ${Object.entries(perSkill).map(([k, v]) => `${SKILL_NAMES[k] || k}: ${v.right}/${v.total}`).join(' · ')}.
            <a href="#/learn/${lang}">Mở lộ trình ${esc(LANGS[lang].name)}</a> · <a href="#/listen">Nghe ở cấp này</a></div>`;
        };
      });
    });
  },

  split(body) {
    const sk = skillsState();
    body.innerHTML = `<section class="card"><h2>Chia phút mỗi ngày cho 3 tiếng</h2>
      <p class="muted small">Mặc định theo kế hoạch: trước mốc Đức giữa tháng 1 thì Deutsch là chính; sau đó 60/45/45, 6 ngày/tuần. Anh chỉnh tại đây, app dùng số này cho kế hoạch hôm nay.</p>
      <div class="grid2">${Object.values(LANGS).map(l => `<label>${esc(l.native)} (phút/ngày)
        <input type="number" min="0" max="480" step="5" data-split="${l.code}" value="${sk.split[l.code]}"></label>`).join('')}</div>
      <p id="split-total" role="status"></p>
      <button class="btn" type="button" id="split-save">Lưu chia phút</button>
      <div id="split-plan"></div></section>`;
    const draw = () => {
      const vals = Object.fromEntries([...body.querySelectorAll('[data-split]')].map(i => [i.dataset.split, Math.max(0, Number(i.value) || 0)]));
      const total = Object.values(vals).reduce((a, b) => a + b, 0);
      body.querySelector('#split-total').textContent = `Tổng ${total} phút/ngày (${(total / 60).toFixed(1)} giờ).`;
      body.querySelector('#split-plan').innerHTML = Object.values(LANGS).map(l => {
        const m = vals[l.code]; if (!m) return '';
        const input = Math.round(m * 0.7), output = Math.round(m * 0.2), grammar = Math.max(0, m - input - output);
        return `<p><strong>${esc(l.native)}</strong> ${m} phút = đầu vào ${input}′ (<a href="#/listen">Nghe</a>/<a href="#/read/${l.code}">Đọc</a>)
          + đầu ra ${output}′ (nói/viết trong <a href="#/lesson/${l.code}">bài học</a>) + ngữ pháp ${grammar}′.</p>`;
      }).join('');
      return vals;
    };
    body.querySelectorAll('[data-split]').forEach(i => i.oninput = draw); draw();
    body.querySelector('#split-save').onclick = () => {
      skillsState().split = draw(); saveSkills();
      Object.entries(skillsState().split).forEach(([lang, m]) => { S().goals[lang] = `${m} phút/ngày`; });
      save(); toast('Đã lưu chia phút 3 tiếng.');
    };
  },

  srs(body) {
    body.innerHTML = `<div data-lang-slot></div>
      <div class="chiprow" role="group" aria-label="Kỹ năng">${['all', 'listening', 'speaking', 'reading', 'writing', 'vocab', 'grammar'].map(s =>
        `<button class="chip" type="button" data-srs-skill="${s}" aria-pressed="${s === 'all'}">${s === 'all' ? 'Tất cả' : SKILL_NAMES[s]}</button>`).join('')}</div>
      <div id="srs-area"></div>
      <section class="card"><h2>Nạp thẻ theo kỹ năng</h2>
      <p class="muted small">Tạo thẻ từ câu lõi bài starter: Nghe (nghe → nghĩa), Nói (nghĩa → nói câu), Đọc (câu → nghĩa), Viết (nghĩa → gõ câu).</p>
      <button class="btn small" type="button" id="srs-seed">Nạp thẻ 4 kỹ năng cho tiếng đang chọn</button></section>`;
    let lang = S().lang, skill = 'all';
    const cardSkill = c => skillsState().skillSrs[c.id]
      || (/-video-|-sentence-/.test(c.id) ? 'listening' : /-c-/.test(c.id) ? 'speaking' : 'vocab');
    const draw = () => {
      const area = body.querySelector('#srs-area');
      const due = srsDue(lang).filter(c => skill === 'all' || cardSkill(c) === skill);
      if (!due.length) {
        area.innerHTML = `<div class="card"><h2>SRS ${esc(LANGS[lang].native)}${skill !== 'all' ? ' · ' + SKILL_NAMES[skill] : ''}</h2>
          <p class="muted">Không có thẻ đến hạn ở mục này. Nạp thẻ bên dưới hoặc lưu câu khi Nghe/Đọc/học bài.</p></div>`; return;
      }
      const c = due[0], cs = cardSkill(c);
      area.innerHTML = `<div class="card srs-card"><p class="muted small">Còn ${due.length} thẻ · ${SKILL_NAMES[cs] || cs} · đã ôn ${c.reps} lần</p>
        <div class="front ${lang === 'zh' ? 'zh' : ''}">${esc(c.front)}</div>
        <p><button class="btn small ghost" type="button" data-speak="${esc(c.front.replace(/\s*\(.*\)$/, ''))}" data-speak-lang="${lang}">▶ Nghe</button></p>
        ${cs === 'writing' ? '<label>Gõ câu của anh<input id="srs-write" autocomplete="off"></label><p class="small" id="srs-write-fb"></p>' : ''}
        ${cs === 'speaking' ? recorderHtml('srs-rec', c.front.replace(/\s*\(.*\)$/, '')) : ''}
        <div id="srs-back" hidden><p>${esc(c.back)}</p>
        <div class="chiprow" style="justify-content:center">${[['Lại (10 phút)', 0], ['Khó', 1], ['Tốt', 2], ['Dễ', 3]]
          .map(([n, g]) => `<button class="chip" type="button" data-grade="${g}">${n}</button>`).join('')}</div></div>
        <button class="btn" type="button" id="srs-show">Hiện đáp án</button></div>`;
      if (cs === 'speaking') bindRecorder(area, 'srs-rec', { lang, target: c.front.replace(/\s*\(.*\)$/, '') });
      area.querySelector('#srs-show').onclick = e => {
        area.querySelector('#srs-back').hidden = false; e.currentTarget.hidden = true;
        const w = area.querySelector('#srs-write');
        if (w) area.querySelector('#srs-write-fb').textContent = w.value.trim()
          ? `Độ trùng từ: ${transcriptScore(c.front, w.value)}% (ước lượng).` : '';
      };
      area.querySelectorAll('[data-grade]').forEach(b => b.onclick = () => {
        srsGrade(c.id, Number(b.dataset.grade));
        if (['listening', 'speaking', 'reading', 'writing'].includes(cs)) addMinutes(lang, 1, cs);
        draw();
      });
    };
    body.querySelectorAll('[data-srs-skill]').forEach(b => b.onclick = () => {
      skill = b.dataset.srsSkill;
      body.querySelectorAll('[data-srs-skill]').forEach(x => x.setAttribute('aria-pressed', x === b)); draw();
    });
    body.querySelector('#srs-seed').onclick = () => {
      const L = LESSONS[lang]; let n = 0;
      L.core.forEach((c, i) => {
        const sent = lang === 'zh' ? c.zh : c[lang];
        const defs = [
          ['listening', `Nghe và hiểu: ${sent}`, c.vi], ['speaking', `Nói câu nghĩa: ${c.vi}`, sent],
          ['reading', sent, `${c.vi} | EN ${c.en} | 中文 ${c.zh} (${c.pinyin}) | DE ${c.de}`],
          ['writing', `Viết câu nghĩa: ${c.vi}`, sent],
        ];
        for (const [sk2, front, back] of defs) {
          const id = `${lang}-${sk2}-${L.id}-${i}`;
          if (srsAdd(id, lang, front, back)) n++;
          skillsState().skillSrs[id] = sk2;
        }
      });
      saveSkills(); toast(`Đã nạp ${n} thẻ mới (${LANGS[lang].name}, 4 kỹ năng).`); draw();
    };
    langPicker(body, lang, l => { lang = l; draw(); });
  },

  errors(body) {
    const draw = () => {
      const errs = S().errors, notes = skillsState().errorNotes;
      body.innerHTML = `<section class="card"><h2>Sổ lỗi</h2>
        <p class="muted small">Lỗi tự gom khi làm bài tập/placement/thi thử. Bấm “Đưa vào SRS” để ôn lại đúng câu đã sai.</p>
        ${errs.length ? `<div style="overflow-x:auto"><table><thead><tr><th>Tiếng</th><th>Câu hỏi</th><th>Anh chọn</th><th>Đúng</th><th></th></tr></thead>
          <tbody>${errs.slice(0, 50).map((e, i) => `<tr><td>${esc(LANGS[e.lang]?.name || e.lang)}</td><td>${esc(e.q)}</td>
            <td class="bad">${esc(e.given)}</td><td class="ok">${esc(e.correct)}</td>
            <td><button class="btn small ghost" type="button" data-err-srs="${i}">Đưa vào SRS</button></td></tr>`).join('')}</tbody></table></div>`
          : '<p class="muted">Chưa có lỗi nào. Làm bài tập trong bài học hoặc placement để sổ tự gom.</p>'}
        <h3>Ghi chú lỗi tự thêm</h3>
        ${notes.map((n, i) => `<p>${esc(n.text)} <span class="muted small">${esc(n.at?.slice(0, 10) || '')}</span>
          <button class="btn small ghost" type="button" data-note-del="${i}">Xoá</button></p>`).join('')}
        <label>Ghi chú mới<textarea id="err-note" placeholder="Ví dụ: hay quên mạo từ der/die/das khi nói nhanh…"></textarea></label>
        <button class="btn small" type="button" id="err-note-add">Thêm ghi chú</button></section>`;
      body.querySelectorAll('[data-err-srs]').forEach(b => b.onclick = () => {
        const e = errs[Number(b.dataset.errSrs)];
        toast(srsAdd(`${e.lang}-err-${e.id}`, e.lang, e.q, `Đáp án đúng: ${e.correct} (anh đã chọn: ${e.given})`)
          ? 'Đã đưa lỗi vào SRS.' : 'Lỗi này đã có trong SRS.');
      });
      body.querySelectorAll('[data-note-del]').forEach(b => b.onclick = () => {
        skillsState().errorNotes.splice(Number(b.dataset.noteDel), 1); saveSkills(); draw();
      });
      body.querySelector('#err-note-add').onclick = () => {
        const v = body.querySelector('#err-note').value.trim(); if (!v) return;
        skillsState().errorNotes.unshift({ text: v, at: new Date().toISOString() }); saveSkills(); draw();
      };
    };
    draw();
  },

  challenges(body) {
    const today = new Date().toISOString().slice(0, 10);
    const list = [
      ['listen-1', 'Nghe 1 video ở cấp của anh, lặp A–B một đoạn khó', '#/listen', 'listening'],
      ['srs-10', 'Ôn hết thẻ SRS đến hạn hôm nay', '#/skills/srs', 'vocab'],
      ['read-1', 'Đọc 1 bài và kể lại 3 câu', '#/read', 'reading'],
      ['speak-1', 'Shadowing 3 câu + ghi âm 1 câu', '#/skills/pronunciation', 'speaking'],
      ['write-1', 'Viết 5 câu trong studio viết', '#/skills/writing', 'writing'],
      ['news-1', 'Đọc báo hằng ngày 1 cấp', '#/skills/news', 'reading'],
    ];
    const draw = () => {
      const done = skillsState().challenges[today] || {};
      const totalExp = Object.values(S().progress).reduce((a, p) => a + p.exp, 0);
      body.innerHTML = `<section class="card"><h2>Thử thách hôm nay (${today})</h2>
        <p><strong>${totalExp} EXP</strong> · chuỗi <strong>${streakDays()} ngày</strong> · hoàn thành ${Object.keys(done).length}/${list.length}</p>
        ${list.map(([id, name, href, skill]) => `<p><label style="display:flex;gap:.6rem;align-items:center">
          <input type="checkbox" data-challenge="${id}" data-skill="${skill}" ${done[id] ? 'checked disabled' : ''} style="width:auto">
          <span>${esc(name)} — <a href="${href}">mở</a> <span class="muted small">(+10 EXP khi xong)</span></span></label></p>`).join('')}
        <p class="muted small">EXP cộng vào tiến độ tiếng đang chọn (${esc(LANGS[S().lang].native)}). Đổi tiếng ở trang Học/Nghe nếu muốn cộng cho tiếng khác.</p></section>`;
      body.querySelectorAll('[data-challenge]').forEach(cb => cb.onchange = () => {
        const sk = skillsState();
        sk.challenges[today] = sk.challenges[today] || {};
        if (sk.challenges[today][cb.dataset.challenge]) return;
        sk.challenges[today][cb.dataset.challenge] = true; saveSkills();
        addMinutes(S().lang, 5, cb.dataset.skill); // +10 EXP
        toast('Xong thử thách, +10 EXP.'); draw();
      });
    };
    draw();
  },

  news(body) {
    body.innerHTML = `<div data-lang-slot></div><div id="news-area"></div>`;
    langPicker(body, S().lang, lang => {
      const area = body.querySelector('#news-area');
      area.innerHTML = '<p class="muted">Đang tải bài đọc/báo từ curriculum…</p>';
      loadReadingLibrary(lang).then(({ manifest, items }) => {
        if (!area.isConnected) return;
        const levels = CURRICULUM_LEVELS[lang];
        const bucket = it => {
          const i = levels.indexOf(it.level);
          return i < 0 ? 1 : i < levels.length / 3 ? 0 : i < levels.length * 2 / 3 ? 1 : 2;
        };
        const names = ['Cấp dễ', 'Cấp vừa', 'Cấp khó'];
        const read = skillsState().newsRead;
        area.innerHTML = `<section class="card"><h2>Báo / bài đọc hằng ngày — ${esc(LANGS[lang].native)}</h2>
          <p class="muted small">${manifest.ok
            ? `Lấy từ curriculum (${items.length} bài đọc/báo).`
            : 'Curriculum chưa có trên máy chủ nên hiện chỉ có bài đọc starter ở cấp hiện tại — app không bịa tin tức.'}
          Đọc xong đánh dấu để tính thử thách.</p></section>
          ${names.map((name, b) => {
            const group = items.filter(it => bucket(it) === b);
            return `<h3>${name}</h3>${group.length ? group.map(it => `<section class="card">
              <span class="badge">${esc(levelLabel(it.level))}</span> <span class="badge">${esc(it.topicTitle || '')}</span>
              <h4 class="${lang === 'zh' ? 'zh' : ''}">${esc(it.title)}</h4>
              <p class="reader ${lang === 'zh' ? 'zh' : ''}">${esc(it.paragraphs[0] || '')}</p>
              ${S().hideVi ? '' : `<p class="muted small">${esc(it.viSummary || '')}</p>`}
              <p><a class="btn small" href="#/read/${lang}/${encodeURIComponent(it.id)}">Đọc toàn bài + nghe</a>
              <button class="btn small ghost" type="button" data-news-read="${esc(it.id)}" ${read[it.id] ? 'disabled' : ''}>${read[it.id] ? 'Đã đọc ✓' : 'Đánh dấu đã đọc'}</button></p>
              </section>`).join('') : '<p class="muted">Chưa có bài ở cấp này trong dataset.</p>'}`;
          }).join('')}`;
        area.querySelectorAll('[data-news-read]').forEach(b => b.onclick = () => {
          skillsState().newsRead[b.dataset.newsRead] = new Date().toISOString(); saveSkills();
          addMinutes(lang, 5, 'reading'); b.disabled = true; b.textContent = 'Đã đọc ✓';
        });
      });
    });
  },

  story(body, ctx) {
    body.innerHTML = `<div data-lang-slot></div><div id="story-area"></div>`;
    langPicker(body, S().lang, lang => {
      const area = body.querySelector('#story-area');
      const L = LESSONS[lang];
      const turns = L.conversation;
      let step = 0, score = 0;
      const draw = () => {
        if (step >= turns.length) {
          skillsState().story[lang] = { score, total: turns.length, at: new Date().toISOString() }; saveSkills();
          area.innerHTML = `<section class="card"><h2>Hết truyện — ${esc(L.titleVi)}</h2>
            <p>Anh chọn đúng mạch hội thoại ${score}/${turns.length} lượt.</p>
            <button class="btn small" type="button" id="story-again">Chơi lại</button>
            <a class="btn small ghost" href="#/lesson/${lang}">Vào bài học đầy đủ</a></section>`;
          area.querySelector('#story-again').onclick = () => { step = 0; score = 0; draw(); };
          return;
        }
        const turn = turns[step];
        const distractors = shuffle(turns.filter((_, i) => i !== step)).slice(0, 2);
        const options = shuffle([turn, ...distractors]);
        area.innerHTML = `<section class="card"><h2>Truyện tương tác — ${esc(L.titleVi)}</h2>
          <p class="muted small">Lượt ${step + 1}/${turns.length} · đúng ${score}. Chọn câu tiếp nối đúng mạch; bấm ▶ để nghe từng lựa chọn.</p>
          ${turns.slice(0, step).map(t => `<div class="turn"><div class="who">${esc(t.who)}</div>
            <div class="${lang === 'zh' ? 'zh' : ''}">${esc(t.text)}${S().hideVi ? '' : `<div class="muted small">${esc(t.vi)}</div>`}</div></div>`).join('')}
          <p><strong>${esc(turn.who)} nói tiếp câu nào?</strong></p>
          ${options.map((o, i) => `<p><button class="chip" type="button" data-story-opt="${i}" style="text-align:left">
            <span class="${lang === 'zh' ? 'zh' : ''}">${esc(o.text)}</span></button>
            <button class="btn small ghost" type="button" data-speak="${esc(o.text)}" data-speak-lang="${lang}">▶</button></p>`).join('')}
          <p class="small" id="story-fb" role="status"></p></section>`;
        area.querySelectorAll('[data-story-opt]').forEach(b => b.onclick = () => {
          const picked = options[Number(b.dataset.storyOpt)];
          const ok = picked === turn;
          if (ok) score++; else recordError(lang, `Truyện: ${turn.who} nói tiếp câu nào?`, picked.text, turn.text);
          area.querySelector('#story-fb').innerHTML = ok
            ? '<span class="ok">Đúng mạch.</span>' : `<span class="bad">Chưa đúng — câu đúng: ${esc(turn.text)}</span>`;
          speak(turn.text, lang);
          setTimeout(() => { step++; if (step >= turns.length) addMinutes(lang, 8, 'reading'); draw(); }, 1400);
        });
      };
      draw();
    });
  },

  interview(body, ctx) {
    body.innerHTML = `<div data-lang-slot></div><div id="iv-area"></div>`;
    langPicker(body, S().lang, lang => {
      const area = body.querySelector('#iv-area');
      const L = LESSONS[lang];
      const questions = [
        ...L.speaking.roleplay.map(r => ({ prompt: r.prompt, hint: r.hint })),
        { prompt: 'Giới thiệu bản thân trong 60 giây: tên, quê, kinh nghiệm thật, vì sao ứng tuyển.', hint: L.core[0]?.[lang] || '' },
        { prompt: 'Điểm mạnh của anh khi làm việc nhóm là gì? Cho một ví dụ thật.', hint: L.core[3]?.[lang] || '' },
        { prompt: 'Nếu chưa hiểu chỉ dẫn của quản lý, anh làm gì?', hint: L.core[5]?.[lang] || '' },
        { prompt: 'Anh có thể bắt đầu làm từ khi nào, làm toàn thời gian được không?', hint: '' },
      ];
      let idx = 0, timer = null, left = 60;
      const draw = () => {
        clearInterval(timer); left = 60;
        const q = questions[idx % questions.length];
        area.innerHTML = `<section class="card"><h2>Phòng phỏng vấn — ${esc(LANGS[lang].native)}</h2>
          <p class="muted small">Câu ${idx + 1}/${questions.length}. Bấm bắt đầu để chạy giờ 60 giây, trả lời thành tiếng, ghi âm lại. Winner đóng vai nhà tuyển dụng khi anh cần hỏi đáp thật.</p>
          <p style="font-size:1.15rem"><strong>${esc(q.prompt)}</strong></p>
          ${q.hint ? `<p class="muted small">Khung gợi ý: <span class="${lang === 'zh' ? 'zh' : ''}">${esc(q.hint)}</span>
            <button class="btn small ghost" type="button" data-speak="${esc(q.hint)}" data-speak-lang="${lang}">▶</button></p>` : ''}
          <p><span class="badge" id="iv-clock">60 giây</span>
          <button class="btn small" type="button" id="iv-start">Bắt đầu trả lời</button>
          <button class="btn small ghost" type="button" id="iv-next">Câu tiếp</button>
          <button class="btn small ghost" type="button" id="iv-winner">Phỏng vấn với Winner</button></p>
          ${recorderHtml('iv-rec', q.hint || L.speaking.shadowing[0])}
          <label>Ghi lại câu trả lời của anh<textarea id="iv-answer" placeholder="Gõ lại ý chính sau khi nói…">${esc(skillsState().interview[`${lang}-${idx}`] || '')}</textarea></label>
          </section>`;
        bindRecorder(area, 'iv-rec', { lang, target: q.hint || L.speaking.shadowing[0],
          onResult: () => addMinutes(lang, 3, 'speaking') });
        area.querySelector('#iv-answer').oninput = e => {
          skillsState().interview[`${lang}-${idx}`] = e.target.value; saveSkills();
        };
        area.querySelector('#iv-start').onclick = () => {
          clearInterval(timer); left = 60;
          timer = setInterval(() => {
            left--; const c = area.querySelector('#iv-clock');
            if (!c) { clearInterval(timer); return; }
            c.textContent = left > 0 ? `${left} giây` : 'Hết giờ — chốt câu trả lời.';
            if (left <= 0) clearInterval(timer);
          }, 1000);
        };
        area.querySelector('#iv-next').onclick = () => { idx++; draw(); };
        area.querySelector('#iv-winner').onclick = () => ctx.openWinner(
          `Đóng vai nhà tuyển dụng phỏng vấn bằng ${LANGS[lang].name} (cấp ${L.level}). Hỏi tôi từng câu một, chờ tôi trả lời, sửa lỗi nhẹ cuối mỗi lượt và giải thích bằng tiếng Việt. Bắt đầu bằng câu: ${q.prompt}`);
      };
      draw();
    });
  },

  mock(body) {
    body.innerHTML = `<div data-lang-slot></div><div id="mock-area"></div>`;
    langPicker(body, S().lang, lang => {
      const area = body.querySelector('#mock-area');
      area.innerHTML = `<section class="card"><h2>Thi thử bấm giờ — ${esc(LANGS[lang].native)}</h2>
        <p class="muted">10 câu trộn từ vựng/ngữ pháp/nghe/đọc từ bài học + curriculum (nếu có), 10 phút. Hết giờ tự nộp.</p>
        <button class="btn" type="button" id="mock-start">Bắt đầu thi thử</button>
        ${skillsState().mock.filter(m => m.lang === lang).slice(-3).map(m =>
          `<p class="small muted">Lần trước: ${m.right}/${m.total} · ${new Date(m.at).toLocaleString('vi-VN')}</p>`).join('')}</section>`;
      area.querySelector('#mock-start').onclick = async () => {
        area.innerHTML = '<p class="muted">Đang gom đề…</p>';
        const { topics } = await loadAllCurriculumTopics(lang);
        const items = shuffle(questionBank(lang, topics)).slice(0, 10);
        let left = 600, timer = null;
        area.innerHTML = `<section class="card"><h2>Thi thử ${esc(LANGS[lang].native)}</h2>
          <p>Còn <strong id="mock-clock">10:00</strong> · ${items.length} câu</p></section>
          ${quizBlock(items, 'mock')}
          <button class="btn" type="button" id="mock-submit">Nộp bài</button><div id="mock-result" role="status"></div>`;
        const submit = () => {
          clearInterval(timer);
          const { right, total, perSkill } = gradeQuiz(area, items, 'mock', lang);
          skillsState().mock.push({ lang, right, total, perSkill, at: new Date().toISOString() }); saveSkills();
          addMinutes(lang, 10, 'grammar');
          area.querySelector('#mock-result').innerHTML = `<div class="notice"><strong>Kết quả: ${right}/${total}</strong>
            (${total ? Math.round(100 * right / total) : 0}%). ${Object.entries(perSkill).map(([k, v]) => `${SKILL_NAMES[k] || k}: ${v.right}/${v.total}`).join(' · ')}.
            Lỗi đã vào <a href="#/skills/errors">sổ lỗi</a>.</div>`;
          area.querySelector('#mock-submit').disabled = true;
        };
        timer = setInterval(() => {
          left--; const c = area.querySelector('#mock-clock');
          if (!c) { clearInterval(timer); return; }
          c.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
          if (left <= 0) submit();
        }, 1000);
        area.querySelector('#mock-submit').onclick = submit;
      };
    });
  },

  pronunciation(body) {
    body.innerHTML = `<div data-lang-slot></div><div id="pron-area"></div>`;
    langPicker(body, S().lang, lang => {
      const area = body.querySelector('#pron-area');
      const L = LESSONS[lang];
      const targets = [...L.speaking.shadowing, ...L.core.map(c => lang === 'zh' ? c.zh : c[lang]).filter(Boolean)];
      const history = skillsState().pronunciation.filter(p => p.lang === lang).slice(-5).reverse();
      area.innerHTML = `<section class="card"><h2>Phòng phát âm — ${esc(LANGS[lang].native)}</h2>
        <label>Chọn câu mẫu<select id="pron-target">${targets.map(t => `<option>${esc(t)}</option>`).join('')}</select></label>
        <div id="pron-rec">${recorderHtml('pron-rec', targets[0])}</div>
        <h3>Lần ghi gần đây</h3>
        ${history.length ? history.map(p => `<p class="small">${new Date(p.at).toLocaleString('vi-VN')} ·
          ${p.score != null ? `trùng từ ${p.score}%` : 'không có transcript'} · <span class="${lang === 'zh' ? 'zh' : ''}">${esc(p.target)}</span></p>`).join('')
          : '<p class="muted small">Chưa có bản ghi nào được chấm.</p>'}</section>`;
      const bind = () => bindRecorder(area, 'pron-rec', {
        lang, target: () => area.querySelector('#pron-target').value,
        onResult: r => {
          skillsState().pronunciation.push({ lang, ...r, at: new Date().toISOString() }); saveSkills();
          addMinutes(lang, 2, 'speaking');
        },
      });
      bind();
      area.querySelector('#pron-target').onchange = e => {
        area.querySelector('.rec-target').textContent = e.target.value;
        speak(e.target.value, lang);
      };
    });
  },

  writing(body, ctx) {
    body.innerHTML = `<div data-lang-slot></div><div id="wr-area"></div>`;
    langPicker(body, S().lang, lang => {
      const area = body.querySelector('#wr-area');
      const L = LESSONS[lang];
      const key = `${lang}-studio`;
      area.innerHTML = `<section class="card"><h2>Studio viết — ${esc(LANGS[lang].native)}</h2>
        <p>${esc(L.writing.prompt)}</p>
        <ul>${L.writing.checklist.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
        <div class="chiprow">${L.vocab.slice(0, 10).map(v =>
          `<button class="chip" type="button" data-insert="${esc(v.term.replace(/\s*\/.*$/, ''))}">${esc(v.term)}</button>`).join('')}</div>
        <label>Bài viết<textarea id="wr-box" style="min-height:180px" placeholder="${esc(L.writing.starter)}">${esc(skillsState().writingStudio[key] || S().writing[L.id] || '')}</textarea></label>
        <p class="small muted"><span id="wr-count">0</span> từ · <span id="wr-check"></span> · tự lưu trên máy</p>
        <button class="btn small" type="button" id="wr-winner">Nhờ Winner chữa bài</button>
        <button class="btn small ghost" type="button" id="wr-speak">▶ Nghe bài của anh (TTS)</button>
        <span class="muted small">Winner cần đăng nhập; không có điểm giả khi offline.</span></section>`;
      const box = area.querySelector('#wr-box');
      const connectors = { en: ['first', 'then', 'because', 'but', 'after'], de: ['zuerst', 'dann', 'weil', 'aber', 'danach'], zh: ['首先', '然后', '因为', '但是', '以后'] }[lang];
      const draw = () => {
        const words = box.value.trim() ? box.value.trim().split(/\s+/).length : 0;
        area.querySelector('#wr-count').textContent = words;
        const used = connectors.filter(c => box.value.toLowerCase().includes(c));
        area.querySelector('#wr-check').textContent = `từ nối đã dùng: ${used.join(', ') || 'chưa có'} (${used.length}/${connectors.length} gợi ý)`;
      };
      box.oninput = () => { skillsState().writingStudio[key] = box.value; saveSkills(); draw(); }; draw();
      area.querySelectorAll('[data-insert]').forEach(b => b.onclick = () => {
        box.value += (box.value && !box.value.endsWith(' ') ? ' ' : '') + b.dataset.insert + ' ';
        box.dispatchEvent(new Event('input')); box.focus();
      });
      area.querySelector('#wr-speak').onclick = () => speak(box.value, lang);
      area.querySelector('#wr-winner').onclick = () => ctx.openWinner(
        `Chữa bài viết ${LANGS[lang].name} (${L.level}) sau đây. Chỉ ra lỗi, sửa từng câu, giải thích bằng tiếng Việt, cho bản viết lại mẫu:\n${box.value || '(chưa viết)'}`);
    });
  },

  simulation(body, ctx) {
    body.innerHTML = `<div data-lang-slot></div><div id="sim-area"></div>`;
    langPicker(body, S().lang, lang => {
      const area = body.querySelector('#sim-area');
      const L = LESSONS[lang];
      const scenarios = [
        ...L.speaking.roleplay.map((r, i) => ({ id: `role-${i}`, title: `Tình huống ${i + 1}`, prompt: r.prompt, hint: r.hint })),
        { id: 'fault', title: 'Báo sự cố', prompt: 'Máy/thiết bị có vấn đề. Báo cho quản lý: chuyện gì, ở đâu, từ khi nào, cần gì.', hint: L.core[7]?.[lang] || '' },
        { id: 'leave', title: 'Xin nghỉ / đổi ca', prompt: 'Xin nghỉ một ngày hoặc đổi ca với đồng nghiệp, nói rõ ngày và lý do ngắn gọn.', hint: '' },
        { id: 'pay', title: 'Hỏi lương / giờ làm', prompt: 'Hỏi về giờ làm, tăng ca và ngày trả lương một cách lịch sự.', hint: '' },
      ];
      area.innerHTML = `<h2>Mô phỏng tình huống — ${esc(LANGS[lang].native)}</h2>
        <p class="muted">Chọn tình huống, nói thành tiếng với khung gợi ý, rồi đóng vai tiếp với Winner (cần đăng nhập). Đánh dấu xong để ghi tiến độ nói.</p>
        <div class="grid2">${scenarios.map(s => `<section class="card" style="margin:0">
          <h3>${esc(s.title)}</h3><p>${esc(s.prompt)}</p>
          ${s.hint ? `<p class="muted small">Khung: <span class="${lang === 'zh' ? 'zh' : ''}">${esc(s.hint)}</span>
            <button class="btn small ghost" type="button" data-speak="${esc(s.hint)}" data-speak-lang="${lang}">▶</button></p>` : ''}
          <p><button class="btn small" type="button" data-sim-winner="${esc(s.prompt)}">Đóng vai với Winner</button>
          <button class="btn small ghost" type="button" data-sim-done="${s.id}" ${skillsState().simulation[`${lang}-${s.id}`] ? 'disabled' : ''}>
            ${skillsState().simulation[`${lang}-${s.id}`] ? 'Đã luyện ✓' : 'Đánh dấu đã luyện'}</button></p></section>`).join('')}</div>`;
      area.querySelectorAll('[data-sim-winner]').forEach(b => b.onclick = () => ctx.openWinner(
        `Mô phỏng tình huống bằng ${LANGS[lang].name} (cấp ${L.level}): ${b.dataset.simWinner}. Bạn đóng vai người đối diện, nói trước một câu ngắn, chờ tôi trả lời, sửa lỗi nhẹ cuối lượt, giải thích bằng tiếng Việt.`));
      area.querySelectorAll('[data-sim-done]').forEach(b => b.onclick = () => {
        skillsState().simulation[`${lang}-${b.dataset.simDone}`] = new Date().toISOString(); saveSkills();
        addMinutes(lang, 5, 'speaking'); b.disabled = true; b.textContent = 'Đã luyện ✓';
      });
    });
  },

  culture(body) {
    const cards = {
      de: [
        ['du / Sie', 'Đồng nghiệp thân quen dùng “du”; quản lý/khách dùng “Sie” cho tới khi họ mời dùng du. Câu an toàn: “Guten Morgen, Frau/Herr …”'],
        ['Đúng giờ', 'Đi làm/ hẹn ở Đức: đến sớm 5–10 phút. Trễ thì báo trước bằng điện thoại, nói rõ trễ bao lâu.'],
        ['Báo ốm', 'Ốm thì gọi báo trước giờ làm và hỏi quy định giấy bác sĩ (Krankmeldung) của công ty, không tự ý nghỉ.'],
      ],
      en: [
        ['Please / thank you / sorry', 'Ba từ này đi kèm gần như mọi câu nhờ vả nơi làm việc tiếng Anh: “Could you help me, please?”'],
        ['Small talk ngắn', 'Chào + hỏi thăm ngắn (“How is your day?”) trước khi vào việc; tránh hỏi lương/tuổi người mới quen.'],
        ['Email lịch sự', 'Mở đầu “Hi Anna,” — kết “Thanks a lot, Daniel”. Câu ngắn, một việc một email.'],
      ],
      zh: [
        ['你 / 您', '“您 (nín)” lịch sự với quản lý/khách lớn tuổi; đồng nghiệp ngang hàng dùng “你 (nǐ)”.'],
        ['Xưng hô', 'Gọi quản lý bằng họ + chức danh (王经理 Wáng jīnglǐ = quản lý Vương) thay vì gọi tên trống.'],
        ['Cảm ơn / xin lỗi', '谢谢 (xièxie) và 不好意思 (bù hǎoyìsi = ngại quá/xin lỗi nhẹ) dùng thường xuyên nơi làm việc.'],
      ],
    };
    body.innerHTML = `<div data-lang-slot></div><div id="culture-area"></div>`;
    langPicker(body, S().lang, lang => {
      const area = body.querySelector('#culture-area');
      area.innerHTML = `<h2>Văn hoá &amp; register — ${esc(LANGS[lang].native)}</h2>
        <div class="grid2">${cards[lang].map(([title, text], i) => `<section class="card" style="margin:0">
          <h3>${esc(title)}</h3><p>${esc(text)}</p>
          <button class="btn small ghost" type="button" data-culture-done="${i}" ${skillsState().cultureDone[`${lang}-${i}`] ? 'disabled' : ''}>
            ${skillsState().cultureDone[`${lang}-${i}`] ? 'Đã nắm ✓' : 'Đánh dấu đã nắm'}</button></section>`).join('')}</div>
        <p class="muted small">Nội dung register cơ bản do Daniel biên soạn; quy định cụ thể từng công ty/nước thì hỏi Winner hoặc nơi làm việc.</p>`;
      area.querySelectorAll('[data-culture-done]').forEach(b => b.onclick = () => {
        skillsState().cultureDone[`${lang}-${b.dataset.cultureDone}`] = true; saveSkills();
        b.disabled = true; b.textContent = 'Đã nắm ✓';
      });
    });
  },

  career(body, ctx) {
    const packs = [
      ['warehouse', 'Kho / bưu cục', 'Nhận hàng, phân loại, đóng gói, dán nhãn, nhập liệu, tra cứu vận đơn, xử lý hàng trả.'],
      ['housekeeping', 'Buồng phòng khách sạn', 'Dọn phòng, thay ga/khăn, báo đồ hỏng/thiếu, chào khách lịch sự.'],
      ['kitchen', 'Bếp / nhà hàng', 'Sơ chế, vệ sinh an toàn thực phẩm, nhận order, báo hết món.'],
      ['sales', 'Bán hàng trực tiếp', 'Chào khách, giới thiệu sản phẩm/thẻ, xử lý từ chối, chốt và cảm ơn.'],
      ['technical', 'Kỹ thuật / vận hành máy', 'Đọc chỉ dẫn vận hành, báo sự cố, an toàn lao động, bàn giao ca.'],
    ];
    body.innerHTML = `<div data-lang-slot></div><div id="career-area"></div>`;
    langPicker(body, S().lang, lang => {
      const area = body.querySelector('#career-area');
      const L = LESSONS[lang];
      area.innerHTML = `<h2>Gói nghề nghiệp — ${esc(LANGS[lang].native)}</h2>
        <p class="muted">Mỗi gói gồm nhiệm vụ cốt lõi + câu lõi dùng ngay của bài hiện tại + luyện phỏng vấn/mô phỏng theo nghề. Từ vựng chuyên sâu từng nghề nằm trong curriculum khi dataset có.</p>
        <div class="grid2">${packs.map(([id, title, desc]) => `<section class="card" style="margin:0">
          <h3>${esc(title)}</h3><p>${esc(desc)}</p>
          <p class="small muted">Câu dùng ngay: <span class="${lang === 'zh' ? 'zh' : ''}">${esc(L.core[5]?.[lang] || '')}</span>
            <button class="btn small ghost" type="button" data-speak="${esc(L.core[5]?.[lang] || '')}" data-speak-lang="${lang}">▶</button></p>
          <p><button class="btn small" type="button" data-career-winner="${esc(title)}">Luyện với Winner</button>
          <a class="btn small ghost" href="#/skills/interview">Phòng phỏng vấn</a>
          <button class="btn small ghost" type="button" data-career-done="${id}" ${skillsState().careerDone[`${lang}-${id}`] ? 'disabled' : ''}>
            ${skillsState().careerDone[`${lang}-${id}`] ? 'Đã luyện ✓' : 'Đánh dấu đã luyện'}</button></p></section>`).join('')}</div>`;
      area.querySelectorAll('[data-career-winner]').forEach(b => b.onclick = () => ctx.openWinner(
        `Luyện tiếng ${LANGS[lang].name} cho nghề “${b.dataset.careerWinner}” (cấp ${L.level}): cho tôi 10 từ/cụm cốt lõi kèm nghĩa Việt và ví dụ, rồi đóng vai một tình huống tại nơi làm việc, hỏi tôi từng câu một.`));
      area.querySelectorAll('[data-career-done]').forEach(b => b.onclick = () => {
        skillsState().careerDone[`${lang}-${b.dataset.careerDone}`] = true; saveSkills();
        addMinutes(lang, 5, 'vocab'); b.disabled = true; b.textContent = 'Đã luyện ✓';
      });
    });
  },
};
