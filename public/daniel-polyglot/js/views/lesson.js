import { S, esc, save, addMinutes, recordError, srsAdd, srsDue, srsGrade, toast } from '../store.js';
import { LANGS, LESSONS, speak, loadTopicVideos } from '../lessons.js';
import { recorderHtml, bindRecorder, skillsState, saveSkills } from './skills.js';

export function clickable(text, lang) {
  if (lang === 'zh') return [...text].map(ch => /[\u4e00-\u9fff]/.test(ch)
    ? `<span class="word zh" tabindex="0" role="button" data-word="${esc(ch)}" data-lang="zh" aria-label="Tra ${esc(ch)}">${esc(ch)}</span>` : esc(ch)).join('');
  return text.split(/(\s+)/).map(tok => /[\p{L}]/u.test(tok)
    ? `<span class="word" tabindex="0" role="button" data-word="${esc(tok.replace(/[^\p{L}\p{N}'-]/gu, ''))}" data-lang="${lang}">${esc(tok)}</span>` : esc(tok)).join('');
}
const speakBtn = (text, lang, label = 'Nghe') => `<button class="btn small ghost" type="button" data-speak="${esc(text)}" data-speak-lang="${lang}" aria-label="${label}: ${esc(text)}">▶ ${label}</button>`;

function quizHtml(items, lang, idPrefix) {
  return items.map((q, i) => `<fieldset class="card" data-quiz="${idPrefix}-${i}" style="margin:.8rem 0">
    <legend><strong>Câu ${i + 1}.</strong> ${esc(q.q)}</legend>
    ${q.options.map((o, j) => `<label style="display:flex;gap:.5rem;align-items:center"><input type="radio" name="${idPrefix}-${i}" value="${j}" style="width:auto"> ${esc(o)}</label>`).join('')}
    <p class="small" data-feedback role="status"></p></fieldset>`).join('')
    + `<button class="btn" type="button" data-check-quiz="${idPrefix}">Kiểm tra đáp án</button>`;
}
function bindQuiz(el, items, lang, idPrefix, skill) {
  el.querySelector(`[data-check-quiz="${idPrefix}"]`)?.addEventListener('click', () => {
    let right = 0;
    items.forEach((q, i) => {
      const fs = el.querySelector(`[data-quiz="${idPrefix}-${i}"]`);
      const picked = fs.querySelector('input:checked');
      const fb = fs.querySelector('[data-feedback]');
      if (!picked) { fb.innerHTML = '<span class="bad">Chưa chọn đáp án.</span>'; return; }
      const ok = Number(picked.value) === q.answer;
      if (ok) right++; else recordError(lang, q.q, q.options[Number(picked.value)], q.options[q.answer]);
      fb.innerHTML = ok ? `<span class="ok">Đúng.</span> ${esc(q.explain)}` : `<span class="bad">Chưa đúng — đáp án: ${esc(q.options[q.answer])}.</span> ${esc(q.explain)}`;
    });
    addMinutes(lang, 3, skill);
    toast(`Đúng ${right}/${items.length} câu. Đã ghi tiến độ ${LANGS[lang].name}.`);
  });
}

export function lessonView(lang, lessonOverride) {
  const L = lessonOverride || LESSONS[lang], l = LANGS[lang], st = S();
  const hideVi = st.hideVi, hidePinyin = st.hidePinyin;
  const vocab = L.vocab.map((v, i) => `<article class="vocab">
    <div class="term ${lang === 'zh' ? 'zh' : ''}">${esc(v.term)} ${speakBtn(v.term.replace(/\s*\/.*$/, ''), lang, '')}</div>
    <div class="reading-note">${esc(v.reading)} · ${esc(v.pos)}</div>
    ${hideVi ? '' : `<p><strong>${esc(v.vi)}</strong></p>`}
    <p class="small muted">Cụm: <em>${esc(v.colloc)}</em></p>
    <p class="${lang === 'zh' ? 'zh' : ''}">${clickable(v.example, lang)}</p>
    ${hideVi ? '' : `<p class="small muted">${esc(v.exVi)}</p>`}
    <button class="btn small ghost" type="button" data-srs-add="${i}">+ Lưu vào SRS</button></article>`).join('');
  const core = L.core.map((c, i) => `<div class="core-sent"><div class="grid">
    ${[['English', c.en, 'en'], ['中文', c.zh, 'zh'], ['Deutsch', c.de, 'de'], ...(hideVi ? [] : [['Tiếng Việt', c.vi, 'vi']])]
      .map(([lab, txt, code]) => `<div><div class="lab">${lab}</div><div class="${code === 'zh' ? 'zh' : ''}">${txt ? esc(txt) : '<span class="muted small">chưa có bản song song trong dataset</span>'}${code === 'zh' && c.pinyin && !hidePinyin ? ` <span class="pinyin">${esc(c.pinyin)}</span>` : ''}</div>
      ${code !== 'vi' && txt ? speakBtn(txt, code, '') : ''}</div>`).join('')}
    </div><button class="btn small ghost" type="button" data-srs-core="${i}">+ Lưu câu vào SRS</button></div>`).join('');
  const dialogue = L.conversation.map(t => `<div class="turn"><div class="who">${esc(t.who)}</div>
    <div><div class="${lang === 'zh' ? 'zh' : ''}">${clickable(t.text, lang)} ${speakBtn(t.text, lang, '')}</div>
    ${hideVi ? '' : `<div class="muted small">${esc(t.vi)}</div>`}</div></div>`).join('');
  const grammar = L.grammar.map((g,gi) => `<article class="card grammar-item"><span class="badge">Chờ duyệt</span><h3>${esc(g.title)}</h3><p>${esc(g.rule)}</p><button class="btn small" type="button" data-grammar-open="${gi}">Học tại một nút</button><dialog class="grammar-dialog" data-grammar-dialog="${gi}"><form method="dialog"><button class="btn small ghost dialog-close" aria-label="Đóng">✕</button></form><h3>${esc(g.title)}</h3><p><strong>Chức năng:</strong> ${esc(g.rule)}</p>
    <div style="overflow-x:auto"><table><tbody>${g.table.map(r => `<tr><td class="${lang === 'zh' ? 'zh' : ''}">${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</tbody></table></div>
    <p><strong>Điều kiện dùng:</strong> Dùng trong ngữ cảnh của bài; đối chiếu tiếng Việt và tránh dịch từng chữ.</p><p class="notice"><strong>Lỗi người Việt thường gặp:</strong> ${esc(g.pitfall)}</p><p><strong>Biến đổi câu:</strong> Thay chủ ngữ/thời gian/địa điểm rồi nói lại.</p><p><strong>Reverse grammar:</strong> Nhìn câu mẫu, tự rút quy tắc trước khi mở giải thích.</p><p><strong>Nhiệm vụ tự do:</strong> Đặt 3 câu thật về công việc của anh bằng cấu trúc này.</p></dialog></article>`).join('');
  const exerciseItems = L.exercises.length ? L.exercises : L.vocab.slice(0, 6).map((v, i, arr) => {
    const others = arr.filter(x => x !== v).slice(0, 3).map(x => x.vi);
    const options = [v.vi, ...others].sort((a, b) => (a.length + i) % 3 - (b.length + i) % 3);
    return { type: 'mcq', q: `“${v.term}” nghĩa là gì?`, options, answer: options.indexOf(v.vi), explain: `${v.term} = ${v.vi}. ${v.example}` };
  });
  const exercises = exerciseItems.map((q, i) => q.type === 'fill'
    ? `<div class="card" data-ex="${i}"><p><strong>${i + 1}.</strong> ${esc(q.q)}</p>
       <label>Đáp án<input data-ex-input autocomplete="off"></label><p class="small" data-feedback role="status"></p></div>`
    : `<fieldset class="card" data-ex="${i}"><legend><strong>${i + 1}.</strong> ${esc(q.q)}</legend>
       ${q.options.map((o, j) => `<label style="display:flex;gap:.5rem"><input type="radio" name="ex-${i}" value="${j}" style="width:auto"> ${esc(o)}</label>`).join('')}
       <p class="small" data-feedback role="status"></p></fieldset>`).join('');
  const tabs = [['overview', 'Tổng quan'], ['vocab', `Từ vựng (${L.vocab.length})`], ['core', 'Câu lõi song song'], ['talk', 'Hội thoại'], ['grammar', 'Ngữ pháp'], ['listen', 'Nghe'], ['read', 'Đọc'], ['speak', 'Nói'], ['write', 'Viết'], ['ex', 'Luyện tập'], ['srs', 'SRS'], ['spiral', 'Ôn xoắn ốc']];
  const html = `
  <section class="hero"><div class="eyebrow">${esc(l.name)} · ${esc(L.level)} · bài tích hợp ~${L.minutes} phút</div>
    <h1 class="${lang === 'zh' ? 'zh' : ''}">${esc(L.title)}</h1><p>${esc(L.titleVi)}</p><p class="muted">${esc(L.goal)}</p>
    <div class="chiprow" role="group" aria-label="Tùy chọn hiển thị">
      <button class="chip" type="button" data-toggle="hideVi" aria-pressed="${hideVi}">${hideVi ? 'Hiện tiếng Việt' : 'Ẩn tiếng Việt (chỉ tiếng đích)'}</button>
      ${lang === 'zh' ? `<button class="chip" type="button" data-toggle="hidePinyin" aria-pressed="${hidePinyin}">${hidePinyin ? 'Hiện pinyin' : 'Ẩn pinyin'}</button>` : ''}
      <button class="chip" type="button" data-goto-tab="listen">▶ Nghe bằng video của bài</button>
    </div></section>
  <div class="tabs" role="tablist" aria-label="Phần của bài học">${tabs.map(([id, name], i) =>
    `<button role="tab" type="button" data-tab="${id}" aria-selected="${i === 0}">${name}</button>`).join('')}</div>
  <section data-panel="overview">
    <div class="card"><h2>Lộ trình 1 buổi (thụ đắc)</h2><ol>
      <li><strong>Đầu vào 70%:</strong> mở tab Nghe (video của chủ đề phát ngay trong bài) + nghe hội thoại lần 1 không tra từ, đoán nghĩa từ ngữ cảnh.</li>
      <li><strong>Đào câu:</strong> mở Câu lõi song song, bấm từ gây tắc để tra, lưu câu vào SRS.</li>
      <li><strong>Đầu ra 20%:</strong> shadowing, roleplay, kể lại bài đọc, viết ngắn.</li>
      <li><strong>Ngữ pháp 10%:</strong> 3 điểm chi tiết rút từ chính câu trong bài, rồi làm bài tập.</li></ol>
      <button class="btn" type="button" id="add-all-srs">Lưu toàn bộ ${L.vocab.length} từ + ${L.core.length} câu vào SRS</button>
      <button class="btn ghost" type="button" id="complete-lesson">Đánh dấu hoàn thành bài (+${L.minutes} phút)</button></div>
    <div class="card"><h2>Ôn xoắn ốc hôm nay</h2>${L.spiral.map(s => `<p><span class="badge">${esc(s.from)}</span><br>
      <span class="${lang === 'zh' ? 'zh' : ''}">${esc(s.text)}</span> ${speakBtn(s.text, lang, '')}<br>
      <span class="muted small">${esc(s.vi)} — ${esc(s.task)}</span></p>`).join('')}</div>
  </section>
  <section data-panel="vocab" hidden><p class="muted">Bấm bất kỳ từ nào trong câu ví dụ để tra. ${L.vocab.length} từ/cụm cốt lõi của bài.</p>${L.vocab.length ? `<div class="vocab-grid">${vocab}</div>` : '<div class="notice">Dataset của chủ đề này chưa có từ vựng.</div>'}</section>
  <section data-panel="core" hidden><div class="listen-first"><button class="btn small" type="button" data-reveal-text>Mở chữ lượt 2</button><span>Lượt 1 chỉ nghe, đoán nghĩa từ ngữ cảnh.</span></div><div class="blur-text" data-blur-text><p class="muted">${L.core.length} câu lõi song song English – 中文 (+pinyin) – Deutsch – Tiếng Việt.</p>${core || '<div class="notice">Dataset của chủ đề này chưa có câu lõi.</div>'}</div></section>
  <section data-panel="talk" hidden><div class="listen-first"><button class="btn small" type="button" data-reveal-text>Mở chữ lượt 2</button><span>Lượt 1 chỉ nghe hội thoại.</span></div><div class="blur-text" data-blur-text><div class="card dialogue">${dialogue || '<p class="muted">Dataset của chủ đề này chưa có hội thoại đầy đủ — dùng roleplay ở tab Nói với Winner.</p>'}</div>
    <button class="btn" type="button" id="play-dialogue">▶ Nghe toàn bộ hội thoại</button>
    <button class="btn ghost" type="button" id="stop-speech">Dừng đọc</button></div></section>
  <section data-panel="grammar" hidden>${grammar || '<div class="notice">Dataset của chủ đề này chưa có điểm ngữ pháp riêng.</div>'}</section>
  <section data-panel="listen" hidden><div class="card"><h2>Nghe bằng video của chủ đề</h2><p>${esc(L.listening.intro)}</p>
    <div id="lesson-videos"><p class="muted">Đang tải video chủ đề…</p></div>
    <p><button class="btn" type="button" id="play-dialogue-2">▶ Nghe hội thoại (không nhìn tab Hội thoại)</button>
    <a class="btn ghost" href="#/listen">Mở thư viện Nghe</a></p></div>
    ${L.listening.questions.length ? quizHtml(L.listening.questions, lang, 'listen') : '<div class="notice">Chủ đề này chưa có câu hỏi nghe trong dataset — nghe video/hội thoại và đào câu vào SRS ở trình phát.</div>'}</section>
  <section data-panel="read" hidden><article class="card"><h2 class="${lang === 'zh' ? 'zh' : ''}">${esc(L.reading.title)}</h2>
    <div class="reader ${lang === 'zh' ? 'zh' : ''}">${L.reading.paragraphs.map(p => `<p>${clickable(p, lang)}</p>`).join('')}</div>
    ${hideVi ? '' : `<p class="muted"><strong>Tóm tắt:</strong> ${esc(L.reading.viSummary)}</p>`}
    <button class="btn small" type="button" id="read-aloud">▶ Đọc toàn bài</button></article>
    ${L.reading.questions.filter(q => q.options?.length > 1).length ? quizHtml(L.reading.questions.filter(q => q.options?.length > 1), lang, 'read') : ''}
    <p><a class="btn small ghost" href="#/read/${lang}">Mở thư viện Đọc</a></p></section>
  <section data-panel="speak" hidden>
    <div class="card"><h2>Shadowing</h2><p class="muted">Nghe mẫu (TTS trên máy), nói đuổi theo ngay, ghi âm lại để tự so sánh. TTS không phải giọng người thật.</p>
    ${L.speaking.shadowing.map(s => `<p class="${lang === 'zh' ? 'zh' : ''}">${clickable(s, lang)} ${speakBtn(s, lang)}</p>`).join('')}
    ${recorderHtml('lesson-rec', L.speaking.shadowing[0] || '')}</div>
    <div class="card"><h2>Roleplay</h2>${L.speaking.roleplay.map((r, i) => `<p><strong>Tình huống ${i + 1}:</strong> ${esc(r.prompt)}<br>
      <span class="muted small">Gợi ý khung: ${esc(r.hint)}</span><br>
      <button class="btn small ghost" type="button" data-winner-roleplay="${esc(r.prompt)}">Đóng vai với Winner</button></p>`).join('')}</div>
  </section>
  <section data-panel="write" hidden><div class="card"><h2>Bài viết</h2><p>${esc(L.writing.prompt)}</p>
    <ul>${L.writing.checklist.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
    <label>Bài của anh<textarea id="writing-box" placeholder="${esc(L.writing.starter)}">${esc(st.writing[L.id] || '')}</textarea></label>
    <p class="small muted"><span id="writing-count">0</span> từ · tự lưu trên máy này</p>
    <button class="btn" type="button" id="writing-winner">Nhờ Winner chữa bài</button>
    <span class="muted small">Cần đăng nhập để gọi AI thật; không có điểm giả khi offline.</span></div></section>
  <section data-panel="ex" hidden>${exercises}<button class="btn" type="button" id="check-ex">Kiểm tra luyện tập</button></section>
  <section data-panel="srs" hidden><div id="srs-area"></div></section>
  <section data-panel="spiral" hidden>${L.spiral.map(s => `<div class="card"><span class="badge">${esc(s.from)}</span>
    <p class="${lang === 'zh' ? 'zh' : ''}" style="font-size:1.15rem">${esc(s.text)} ${speakBtn(s.text, lang)}</p>
    <p class="muted">${esc(s.vi)}</p><p><strong>Nhiệm vụ:</strong> ${esc(s.task)}</p></div>`).join('')}</section>`;
  return { html, bind(el, ctx) {
    const switchTab = id => {
      el.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', x.dataset.tab === id));
      el.querySelectorAll('[data-panel]').forEach(p => p.hidden = p.dataset.panel !== id);
      if (id === 'srs') renderSrs();
    };
    el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => switchTab(b.dataset.tab));
    el.querySelectorAll('[data-reveal-text]').forEach(b=>b.onclick=()=>{const box=b.closest('section')?.querySelector('[data-blur-text]'); box?.classList.add('revealed'); b.textContent='Đã mở chữ lượt 2';});
    el.querySelectorAll('[data-grammar-open]').forEach(b=>b.onclick=()=>el.querySelector(`[data-grammar-dialog="${b.dataset.grammarOpen}"]`)?.showModal());
    el.querySelectorAll('[data-goto-tab]').forEach(b => b.onclick = () => switchTab(b.dataset.gotoTab));
    // Nghe tab: topic videos embedded in the lesson (no separate Video area).
    loadTopicVideos(L, 6).then(vs => {
      const box = el.querySelector('#lesson-videos'); if (!box) return;
      if (!vs.length) { box.innerHTML = '<p class="muted">Chưa tìm được video cho chủ đề này trong thư viện Nghe.</p>'; return; }
      const [first, ...rest] = vs;
      box.innerHTML = `<div class="player-wrap"><iframe title="${esc(first.title)}"
          src="https://www.youtube-nocookie.com/embed/${esc(first.id)}?rel=0&cc_load_policy=1"
          allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen
          referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
        <p class="small"><strong>${esc(first.title)}</strong> <span class="muted">${esc(first.channel || '')}</span>
        <a href="#/listen/${esc(first.id)}">Mở trình phát Nghe đầy đủ (A–B, shadowing, đào câu)</a></p>
        ${rest.length ? `<div class="row">${rest.map(v => `<a class="vcard" href="#/listen/${esc(v.id)}">
          <img loading="lazy" alt="" src="https://i.ytimg.com/vi/${esc(v.id)}/hqdefault.jpg">
          <div class="pad"><span class="badge">${esc(v.level || '')}</span><h3>${esc(v.title)}</h3>
          <p class="muted small">${esc(v.topic || '')}</p></div></a>`).join('')}</div>` : ''}`;
    }).catch(() => {
      const box = el.querySelector('#lesson-videos');
      if (box) box.innerHTML = '<p class="muted">Không tải được danh sách video chủ đề (mạng). Hội thoại TTS bên dưới vẫn nghe được.</p>';
    });
    el.querySelectorAll('[data-toggle]').forEach(b => b.onclick = () => { S()[b.dataset.toggle] = !S()[b.dataset.toggle]; save(); ctx.rerender(); });
    const addVocab = i => { const v = L.vocab[i]; return srsAdd(`${lang}-v-${v.term}`, lang, v.term + (v.reading && v.reading !== '—' ? ` (${v.reading})` : ''), `${v.vi} · ${v.example}`); };
    const addCore = i => { const c = L.core[i]; return srsAdd(`${lang}-c-${i}`, lang, lang === 'zh' ? c.zh : c[lang], `${c.vi} | EN: ${c.en} | 中文: ${c.zh} (${c.pinyin}) | DE: ${c.de}`); };
    el.querySelectorAll('[data-srs-add]').forEach(b => b.onclick = () => toast(addVocab(+b.dataset.srsAdd) ? 'Đã lưu vào SRS.' : 'Thẻ đã có trong SRS.'));
    el.querySelectorAll('[data-srs-core]').forEach(b => b.onclick = () => toast(addCore(+b.dataset.srsCore) ? 'Đã lưu câu vào SRS.' : 'Câu đã có trong SRS.'));
    el.querySelector('#add-all-srs').onclick = () => {
      let n = 0; L.vocab.forEach((_, i) => addVocab(i) && n++); L.core.forEach((_, i) => addCore(i) && n++);
      toast(`Đã thêm ${n} thẻ mới vào SRS ${l.name}.`);
    };
    el.querySelector('#complete-lesson').onclick = () => {
      const p = S().progress[lang];
      if (!p.lessonsDone.includes(L.id)) p.lessonsDone.push(L.id);
      addMinutes(lang, L.minutes, 'vocab'); toast('Đã ghi hoàn thành bài. Ngày mai bài mới sẽ ôn xoắn ốc bài này.');
    };
    const playDialogue = () => { speechSynthesis?.cancel(); L.conversation.forEach(t => {
      const u = new SpeechSynthesisUtterance(t.text); u.lang = l.speech; u.rate = 0.92; speechSynthesis.speak(u); }); addMinutes(lang, 5, 'listening'); };
    el.querySelector('#play-dialogue').onclick = playDialogue;
    el.querySelector('#play-dialogue-2').onclick = playDialogue;
    el.querySelector('#stop-speech').onclick = () => speechSynthesis?.cancel();
    el.querySelector('#read-aloud').onclick = () => { L.reading.paragraphs.forEach(p => speak(p, lang)); addMinutes(lang, 4, 'reading'); };
    bindQuiz(el, L.listening.questions, lang, 'listen', 'listening');
    bindQuiz(el, L.reading.questions.filter(q => q.options?.length > 1), lang, 'read', 'reading');
    el.querySelector('#check-ex').onclick = () => {
      let right = 0;
      exerciseItems.forEach((q, i) => {
        const box = el.querySelector(`[data-ex="${i}"]`), fb = box.querySelector('[data-feedback]');
        if (q.type === 'fill') {
          const given = box.querySelector('[data-ex-input]').value.trim();
          const ok = given.toLowerCase() === q.answer.toLowerCase();
          if (ok) right++; else if (given) recordError(lang, q.q, given, q.answer);
          fb.innerHTML = ok ? `<span class="ok">Đúng.</span> ${esc(q.explain)}` : `<span class="bad">Đáp án: ${esc(q.answer)}.</span> ${esc(q.explain)}`;
        } else {
          const picked = box.querySelector('input:checked');
          if (!picked) { fb.innerHTML = '<span class="bad">Chưa chọn.</span>'; return; }
          const ok = Number(picked.value) === q.answer;
          if (ok) right++; else recordError(lang, q.q, q.options[Number(picked.value)], q.options[q.answer]);
          fb.innerHTML = ok ? `<span class="ok">Đúng.</span> ${esc(q.explain)}` : `<span class="bad">Đáp án: ${esc(q.options[q.answer])}.</span> ${esc(q.explain)}`;
        }
      });
      addMinutes(lang, 5, 'grammar'); toast(`Luyện tập: đúng ${right}/${exerciseItems.length}.`);
    };
    // writing autosave
    const wb = el.querySelector('#writing-box'), wc = el.querySelector('#writing-count');
    const count = () => wc.textContent = wb.value.trim() ? wb.value.trim().split(/\s+/).length : 0;
    wb.oninput = () => { S().writing[L.id] = wb.value; save(); count(); }; count();
    el.querySelector('#writing-winner').onclick = () => ctx.openWinner(
      `Chữa bài viết ${l.name} (${L.level}) sau đây. Chỉ ra lỗi, sửa từng câu, giải thích bằng tiếng Việt, cho bản viết lại mẫu. Bài viết:\n${wb.value || '(chưa viết)'}`);
    el.querySelectorAll('[data-winner-roleplay]').forEach(b => b.onclick = () => ctx.openWinner(
      `Đóng vai roleplay ${l.name} (${L.level}) với tôi. Tình huống: ${b.dataset.winnerRoleplay}. Bạn nói trước một câu ngắn bằng ${l.name}, chờ tôi trả lời, sửa lỗi nhẹ cuối lượt.`));
    bindRecorder(el, 'lesson-rec', { lang, target: L.speaking.shadowing[0] || '',
      onResult: r => { skillsState().pronunciation.push({ lang, ...r, at: new Date().toISOString() }); saveSkills(); addMinutes(lang, 3, 'speaking'); } });
    function renderSrs() {
      const area = el.querySelector('#srs-area');
      const due = srsDue(lang);
      if (!due.length) { area.innerHTML = `<div class="card"><h2>SRS ${esc(l.name)}</h2>
        <p class="muted">Không có thẻ đến hạn. Lưu từ/câu từ các tab trên, hoặc bấm nút ở Tổng quan để nạp toàn bộ bài.</p></div>`; return; }
      const c = due[0];
      area.innerHTML = `<div class="card srs-card"><p class="muted small">Còn ${due.length} thẻ đến hạn · thẻ đã ôn ${c.reps} lần</p>
        <div class="front ${lang === 'zh' ? 'zh' : ''}">${esc(c.front)}</div>
        <p>${speakBtn(c.front.replace(/\s*\(.*\)$/, ''), lang)}</p>
        <div id="srs-back" hidden><p>${esc(c.back)}</p>
        <div class="chiprow" style="justify-content:center">
          ${[['Lại (10 phút)', 0], ['Khó', 1], ['Tốt', 2], ['Dễ', 3]].map(([n, g]) => `<button class="chip" type="button" data-grade="${g}">${n}</button>`).join('')}
        </div></div>
        <button class="btn" type="button" id="srs-show">Hiện đáp án <span class="kbd">Space</span></button></div>`;
      area.querySelector('#srs-show').onclick = e => { area.querySelector('#srs-back').hidden = false; e.currentTarget.hidden = true; };
      area.querySelectorAll('[data-grade]').forEach(b => b.onclick = () => { srsGrade(c.id, +b.dataset.grade); renderSrs(); });
    }
  } };
}
export function readerView(lang) {
  const L = LESSONS[lang];
  return { html: `<section class="hero"><div class="eyebrow">Đọc · ${esc(LANGS[lang].name)} · ${esc(L.level)}</div>
    <h1 class="${lang === 'zh' ? 'zh' : ''}">${esc(L.reading.title)}</h1>
    <p>Bấm bất kỳ từ/chữ nào để tra ngay. Bôi đen một cụm để tra cả cụm. Mở thư viện Đọc để xem truyện/bài phân cấp và nhập bài của anh.</p></section>
    <article class="card"><div class="reader ${lang === 'zh' ? 'zh' : ''}">${L.reading.paragraphs.map(p => `<p>${clickable(p, lang)}</p>`).join('')}</div>
    <p class="muted"><strong>Tóm tắt:</strong> ${esc(L.reading.viSummary)}</p>
    <button class="btn small" type="button" id="reader-aloud">▶ Đọc toàn bài (TTS)</button>
    <a class="btn small ghost" href="#/lesson/${lang}">Vào bài học đầy đủ</a></article>
    <div class="card"><h2>Truyện/bài đọc khác</h2><div class="row" style="padding-bottom:0">
    ${Object.values(LANGS).map(x => `<a class="vcard" href="#/read/${x.code}"><div class="pad"><span class="badge">${esc(x.name)}</span>
      <h3 class="${x.code === 'zh' ? 'zh' : ''}">${esc(LESSONS[x.code].reading.title)}</h3></div></a>`).join('')}</div></div>`,
    bind(el) { el.querySelector('#reader-aloud').onclick = () => L.reading.paragraphs.forEach(p => speak(p, lang)); } };
}
