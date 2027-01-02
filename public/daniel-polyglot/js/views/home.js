import { S, esc, srsDue } from '../store.js';
import { LANGS, LESSONS, loadVideos } from '../lessons.js';

const ROADMAP = {
  en: ['A1 Foundation', 'A2 Everyday', 'B1 Work & Travel', 'B2 IELTS 6.5', 'C1 IELTS 7.0+', 'C2 Mastery'],
  zh: ['HSK 1', 'HSK 2', 'HSK 3', 'HSK 4', 'HSK 5', 'HSK 6', 'HSK 7–9'],
  de: ['A1', 'A2', 'B1 telc', 'B2 telc', 'C1', 'C2'],
};
export function videoCard(v) {
  return `<a class="vcard" href="#/video/${esc(v.id)}">
    <img loading="lazy" alt="" src="https://i.ytimg.com/vi/${esc(v.id)}/hqdefault.jpg">
    <div class="pad"><span class="badge">${esc(LANGS[v.lang].name)} · ${esc(v.level)}</span>
    <h3>${esc(v.title)}</h3><p class="muted small">${esc(v.topic)}</p></div></a>`;
}
export function homeView() {
  const st = S();
  const cards = Object.values(LANGS).map(l => {
    const p = st.progress[l.code], due = srsDue(l.code).length;
    return `<a class="langcard" data-l="${l.code}" href="#/${l.code}">
      <span class="code" aria-hidden="true">${l.code.toUpperCase()}</span>
      <div class="big ${l.code === 'zh' ? 'zh' : ''}">${esc(l.native)}</div>
      <p class="muted">${esc(l.tag)}</p><p><span class="badge">${esc(l.level)}</span></p>
      <p class="small">${p.minutes} phút đã học · ${p.exp} EXP · ${due} thẻ đến hạn ôn</p></a>`;
  }).join('');
  const today = Object.values(LANGS).map(l => {
    const L = LESSONS[l.code];
    return `<div class="card" style="margin:0"><span class="badge">${esc(l.name)} · ${esc(L.level)}</span>
      <h3 class="${l.code === 'zh' ? 'zh' : ''}">${esc(L.title)}</h3><p class="muted small">${esc(L.titleVi)} · ~${L.minutes} phút</p>
      <a class="btn small" href="#/lesson/${l.code}">Học bài hôm nay</a></div>`;
  }).join('');
  return { html: `
    <section class="hero"><div class="eyebrow">Daniel PolyGlot · Học viện ngôn ngữ</div>
      <h1>Ba ngôn ngữ.<br>Một con đường đi làm.</h1>
      <p>Thụ đắc ngôn ngữ: ~70% đầu vào hiểu được, 20% kể lại &amp; đóng vai, 10% ngữ pháp chi tiết.
      Mỗi ngày một bài tích hợp — từ vựng, câu lõi song song Anh–Trung (+pinyin)–Đức–Việt, nghe, nói, đọc, viết và ôn xoắn ốc.</p></section>
    <h2>Chọn chương trình</h2><div class="langgrid">${cards}</div>
    <h2>Hôm nay</h2><div class="row">${today}</div>
    <h2>Video gợi ý <span class="muted small">(phát nhúng ngay trong app)</span></h2>
    <div class="row" id="home-videos"><p class="muted">Đang tải thư viện video…</p></div>
    <div class="notice"><strong>Giai đoạn 1:</strong> mỗi tiếng có 1 bài mẫu tích hợp đầy đủ để anh duyệt chuẩn nội dung.
    Lộ trình tới cấp cao nhất (Anh/Đức C2, Trung HSK 7–9) đã có khung; nội dung các cấp còn lại đang biên soạn, chưa hiển thị số liệu giả.</div>`,
    bind(el) { loadVideos().then(vs => { const n = el.querySelector('#home-videos'); if (n) n.innerHTML = vs.map(videoCard).join('') || '<p class="muted">Chưa có video.</p>'; }); } };
}
export function programView(lang) {
  const l = LANGS[lang], L = LESSONS[lang], st = S(), p = st.progress[lang];
  const road = ROADMAP[lang].map((r, i) => `<div class="card" style="margin:0;${i === 0 || (lang === 'de' && i === 2) ? 'border-color:var(--accent)' : ''}">
    <h3 style="margin:.2rem 0">${esc(r)}</h3>
    <p class="muted small">${(lang === 'de' && i === 2) || (lang !== 'de' && i === 0) ? 'Bài mẫu giai đoạn 1 đã sẵn sàng bên dưới.' : 'Đang biên soạn theo giáo trình — chưa mở.'}</p></div>`).join('');
  return { html: `
    <section class="hero"><div class="eyebrow">${esc(l.level)}</div>
      <h1 class="${lang === 'zh' ? 'zh' : ''}">${esc(l.native)}</h1><p>${esc(l.tag)}. Mục tiêu: ${esc(st.goals[lang] || '')}</p>
      <p class="small muted">${p.minutes} phút · ${p.exp} EXP · chuỗi ${p.days.length} ngày học · ${srsDue(lang).length} thẻ SRS đến hạn</p>
      <p><a class="btn" href="#/lesson/${lang}">Bài hôm nay: ${esc(L.titleVi)}</a>
      <a class="btn ghost" href="#/video">Thư viện video</a> <a class="btn ghost" href="#/read/${lang}">Đọc truyện</a></p></section>
    <h2>Lộ trình</h2><div class="row">${road}</div>
    <h2>Video ${esc(l.name)}</h2><div class="row" id="prog-videos"><p class="muted">Đang tải…</p></div>`,
    bind(el) { loadVideos().then(vs => { const n = el.querySelector('#prog-videos'); if (n) n.innerHTML = vs.filter(v => v.lang === lang).map(videoCard).join(''); }); } };
}
export function progressView() {
  const st = S();
  const skillNames = { listening: 'Nghe', speaking: 'Nói', reading: 'Đọc', writing: 'Viết', vocab: 'Từ vựng', grammar: 'Ngữ pháp' };
  const blocks = Object.values(LANGS).map(l => {
    const p = st.progress[l.code];
    const skills = Object.entries(skillNames).map(([k, name]) => `
      <div><div style="display:flex;justify-content:space-between"><span>${name}</span><span class="muted">${p.skills[k]}%</span></div>
      <div class="progressbar" role="progressbar" aria-valuenow="${p.skills[k]}" aria-valuemin="0" aria-valuemax="100" aria-label="${name} ${esc(l.name)}"><i style="width:${p.skills[k]}%"></i></div></div>`).join('');
    return `<section class="card"><h2 class="${l.code === 'zh' ? 'zh' : ''}">${esc(l.native)}</h2>
      <p class="muted small">${p.minutes} phút đầu vào/đầu ra · ${p.exp} EXP · ${p.days.length} ngày có học · bài đã xong: ${p.lessonsDone.length} · SRS đến hạn: ${srsDue(l.code).length}/${Object.values(st.srs).filter(c => c.lang === l.code).length} thẻ</p>
      <div class="grid2">${skills}</div>
      <label>Mục tiêu ${esc(l.name)}<input data-goal="${l.code}" value="${esc(st.goals[l.code] || '')}"></label></section>`;
  }).join('');
  const errors = st.errors.slice(0, 20).map(e => `<tr><td>${esc(LANGS[e.lang]?.name || e.lang)}</td><td>${esc(e.q)}</td><td class="bad">${esc(e.given)}</td><td class="ok">${esc(e.correct)}</td></tr>`).join('');
  return { html: `<section class="hero"><div class="eyebrow">Trung tâm tiến độ</div><h1>Tiến độ ba ngôn ngữ</h1>
    <p>Số liệu lấy từ hoạt động thật trên máy này (local-first). Đồng bộ tài khoản là giai đoạn sau — chưa có số liệu máy chủ giả.</p></section>
    ${blocks}
    <section class="card"><h2>Sổ lỗi gần đây</h2>${errors ? `<div style="overflow-x:auto"><table><thead><tr><th>Tiếng</th><th>Câu hỏi</th><th>Anh chọn</th><th>Đúng</th></tr></thead><tbody>${errors}</tbody></table></div>` : '<p class="muted">Chưa có lỗi nào được ghi. Làm bài tập trong bài học để sổ lỗi tự gom.</p>'}</section>`,
    bind(el, ctx) { el.querySelectorAll('[data-goal]').forEach(i => i.onchange = () => { S().goals[i.dataset.goal] = i.value; ctx.save(); }); } };
}
