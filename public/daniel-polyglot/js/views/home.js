import { S, esc, srsDue } from '../store.js';
import { LANGS, LESSONS, VIDEO_LEVELS, CURRENT_VIDEO_LEVEL, levelLabel, loadVideoManifest, loadVideos, loadCurriculumManifest, loadCurriculumLevel, loadReadingLibrary, fmtTime } from '../lessons.js';
import { placementSuggestion, skillsState, streakDays } from './skills.js';

const ROADMAP = {
  en: ['A1 Foundation', 'A2 Everyday', 'B1 Work & Travel', 'B2 IELTS 6.5', 'C1 IELTS 7.0+', 'C2 Mastery'],
  zh: ['HSK 1', 'HSK 2', 'HSK 3', 'HSK 4', 'HSK 5', 'HSK 6', 'HSK 7–9'],
  de: ['A1', 'A2', 'B1 telc', 'B2 telc', 'C1', 'C2'],
};
export function videoCard(v) {
  const level = String(v.level || '').replace(/^HSK(\d)$/, 'HSK $1');
  return `<a class="vcard" href="#/listen/${esc(v.id)}">
    <img loading="lazy" alt="" src="https://i.ytimg.com/vi/${esc(v.id)}/hqdefault.jpg">
    <div class="pad"><span class="badge">${esc(LANGS[v.lang].name)} · ${esc(level)}</span>
    ${v.durationSec ? `<span class="badge">${fmtTime(v.durationSec)}</span>` : ''}
    <h3>${esc(v.title)}</h3><p class="muted small">${esc(v.topic || '')}${v.channel ? ` · ${esc(v.channel)}` : ''}</p></div></a>`;
}
// Dashboard: ONLY the selected language (switch via the compact top-corner
// language button). No three-language cards; the 3-language progress centre
// lives on its own Tiến độ page.
export function homeView() {
  const lang = LANGS[S().lang] ? S().lang : 'de';
  const l = LANGS[lang], L = LESSONS[lang], st = S(), p = st.progress[lang];
  const due = srsDue(lang).length;
  const errors = st.errors.filter(e => e.lang === lang).length;
  const level = placementSuggestion(lang);
  const skillNames = { listening: 'Nghe', speaking: 'Nói', reading: 'Đọc', writing: 'Viết', vocab: 'Từ vựng', grammar: 'Ngữ pháp' };
  const skills = Object.entries(skillNames).map(([k, name]) => `
    <div><div style="display:flex;justify-content:space-between"><span>${name}</span><span class="muted">${p.skills[k]}%</span></div>
    <div class="progressbar" role="progressbar" aria-valuenow="${p.skills[k]}" aria-valuemin="0" aria-valuemax="100" aria-label="${name} ${esc(l.name)}"><i style="width:${p.skills[k]}%"></i></div></div>`).join('');
  const continueWatching = Object.entries(st.videoProgress || {})
    .filter(([, v]) => v.lang === lang && v.seconds > 10 && !v.completed)
    .sort((a, b) => String(b[1].lastAt).localeCompare(String(a[1].lastAt)))[0];
  return { html: `
    <section class="hero dash-hero"><div class="eyebrow">Hôm nay · ${esc(l.native)} · cấp ${esc(levelLabel(level))}</div>
      <h1 class="${lang === 'zh' ? 'zh' : ''}">Học ${esc(l.native)} hôm nay</h1>
      <p>${esc(l.tag)}. Mục tiêu: ${esc(st.goals[lang] || '')} · ${skillsState().split[lang]} phút/ngày theo chia phút hiện tại.
      Đổi ngôn ngữ bằng nút <strong>${esc(l.native)} ▾</strong> ở góc trên.</p>
      <div class="chiprow">
        <a class="chip" href="#/learn/${lang}" style="text-decoration:none">✦ Học / lộ trình</a>
        <a class="chip" href="#/listen" style="text-decoration:none">▶ Nghe bằng video</a>
        <a class="chip" href="#/read/${lang}" style="text-decoration:none">▤ Đọc</a>
        <a class="chip" href="#/skills/srs" style="text-decoration:none">Ôn tập (${due} thẻ)</a>
        <a class="chip" href="#/progress" style="text-decoration:none">Tiến độ 3 tiếng</a>
      </div></section>

    <h2>Nhiệm vụ hôm nay</h2>
    <div class="grid2">
      <section class="card" style="margin:0"><span class="badge">Bài tích hợp · ${esc(L.level)}</span>
        <h3 class="${lang === 'zh' ? 'zh' : ''}">${esc(L.title)}</h3>
        <p class="muted small">${esc(L.titleVi)} · ~${L.minutes} phút · từ vựng, câu lõi song song, nghe, đọc, nói, viết</p>
        <a class="btn small" href="#/lesson/${lang}">Học bài hôm nay</a></section>
      <section class="card" style="margin:0"><span class="badge">Học tiếp · ${esc(levelLabel(level))}</span>
        <div id="dash-continue"><p class="muted small">Đang tìm chủ đề tiếp theo trong lộ trình…</p></div></section>
      <section class="card" style="margin:0"><span class="badge">Ôn tập</span>
        <h3>${due} thẻ SRS đến hạn</h3>
        <p class="muted small">${errors} lỗi ${esc(l.name)} trong sổ lỗi · chuỗi ${streakDays()} ngày</p>
        <a class="btn small" href="#/skills/srs">Ôn ngay</a>
        <a class="btn small ghost" href="#/skills/challenges">Thử thách hôm nay</a></section>
      <section class="card" style="margin:0"><span class="badge">Đọc</span>
        <div id="dash-reading"><p class="muted small">Đang tải bài đọc ${esc(l.name)}…</p></div></section>
    </div>

    <h2>Nghe bằng video <span class="muted small">(${esc(l.name)} · ${esc(levelLabel(level))} — phát nhúng trong app)</span></h2>
    ${continueWatching ? `<p class="small">Nghe tiếp: <a href="#/listen/${esc(continueWatching[0])}">${esc(continueWatching[1].title || continueWatching[0])}</a>
      · đã nghe tới ${fmtTime(continueWatching[1].seconds)}</p>` : ''}
    <div class="row" id="home-videos"><p class="muted">Đang tải thư viện nghe…</p></div>
    <div class="notice" id="library-note">Đang kiểm tra thư viện nghe ${esc(l.name)}…</div>

    <section class="card"><h2>Tiến độ ${esc(l.native)}</h2>
      <p class="muted small">${p.minutes} phút đã học · ${p.exp} EXP · ${p.days.length} ngày có học · bài đã xong: ${p.lessonsDone.length}
      · SRS đến hạn ${due}/${Object.values(st.srs).filter(c => c.lang === lang).length} thẻ.
      Trung tâm tiến độ cả ba tiếng ở <a href="#/progress">trang Tiến độ</a>.</p>
      <div class="grid2">${skills}</div></section>`,
    bind(el) {
      // Continue: first unfinished curriculum topic at the suggested level.
      loadCurriculumManifest(lang).then(async manifest => {
        const box = el.querySelector('#dash-continue'); if (!box) return;
        if (!manifest.ok) {
          box.innerHTML = `<h3>Lộ trình ${esc(l.native)}</h3>
            <p class="muted small">Curriculum chưa có trên máy chủ — học bài starter và nghe/đọc theo cấp trong lúc chờ dataset.</p>
            <a class="btn small" href="#/learn/${lang}">Mở trang Học</a>`;
          return;
        }
        const topics = await loadCurriculumLevel(lang, level, manifest);
        const next = topics.find(t => !p.lessonsDone.includes(t.id)) || topics[0];
        box.innerHTML = next ? `<h3 class="${lang === 'zh' ? 'zh' : ''}">${esc(next.title)}</h3>
          <p class="muted small">${esc(next.titleVi || '')} · ${next.vocab.length} từ/cụm · ${next.core.length} câu lõi · ~${next.minutes} phút</p>
          <a class="btn small" href="#/topic/${lang}/${encodeURIComponent(next.id)}">Học tiếp chủ đề này</a>
          <a class="btn small ghost" href="#/learn/${lang}">Toàn bộ lộ trình</a>`
          : `<p class="muted small">Cấp ${esc(levelLabel(level))} chưa có chủ đề trong dataset.</p>
             <a class="btn small" href="#/learn/${lang}">Mở trang Học</a>`;
      });
      loadReadingLibrary(lang).then(({ items }) => {
        const box = el.querySelector('#dash-reading'); if (!box) return;
        const item = items.find(i => i.level === level) || items[0];
        box.innerHTML = item ? `<h3 class="${lang === 'zh' ? 'zh' : ''}">${esc(item.title)}</h3>
          <p class="muted small">${esc(levelLabel(item.level))} · ${item.paragraphs.length} đoạn · bấm từ để tra, nghe TTS từng câu</p>
          <a class="btn small" href="#/read/${lang}/${encodeURIComponent(item.id)}">Đọc bài này</a>
          <a class="btn small ghost" href="#/read/${lang}">Thư viện đọc</a>`
          : `<p class="muted small">Chưa có bài đọc ${esc(l.name)} trong dataset.</p>
             <a class="btn small" href="#/read/${lang}">Mở trang Đọc</a>`;
      });
      Promise.all([loadVideoManifest(), loadVideos(lang, level)]).then(([manifest, vs]) => {
        const n = el.querySelector('#home-videos');
        if (n) n.innerHTML = vs.slice(0, 8).map(videoCard).join('') || '<p class="muted">Chưa có video nghe ở cấp này.</p>';
        const note = el.querySelector('#library-note');
        if (note) note.innerHTML = `<strong>Thư viện Nghe ${esc(l.name)}:</strong> ${manifest.counts?.[lang] ?? vs.length} video phân cấp đã kiểm tra metadata/embed
          (toàn thư viện ${manifest.total || 0} video ba tiếng). <a href="#/listen">Mở thư viện Nghe</a>.`;
      });
    } };
}
export function programView(lang) {
  const l = LANGS[lang], L = LESSONS[lang], st = S(), p = st.progress[lang];
  const road = ROADMAP[lang].map((r, i) => `<div class="card" style="margin:0;${i === 0 || (lang === 'de' && i === 2) ? 'border-color:var(--accent)' : ''}">
    <h3 style="margin:.2rem 0">${esc(r)}</h3>
    <p class="muted small">${(lang === 'de' && i === 2) || (lang !== 'de' && i === 0) ? 'Bài tích hợp hiện tại đã sẵn sàng bên dưới.' : 'Đang biên soạn theo giáo trình — chưa mở.'}</p></div>`).join('');
  return { html: `
    <section class="hero"><div class="eyebrow">${esc(l.level)}</div>
      <h1 class="${lang === 'zh' ? 'zh' : ''}">${esc(l.native)}</h1><p>${esc(l.tag)}. Mục tiêu: ${esc(st.goals[lang] || '')}</p>
      <p class="small muted">${p.minutes} phút · ${p.exp} EXP · chuỗi ${p.days.length} ngày học · ${srsDue(lang).length} thẻ SRS đến hạn</p>
      <p><a class="btn" href="#/lesson/${lang}">Bài hôm nay: ${esc(L.titleVi)}</a>
      <a class="btn ghost" href="#/learn/${lang}">Lộ trình học</a> <a class="btn ghost" href="#/listen">Nghe bằng video</a> <a class="btn ghost" href="#/read/${lang}">Đọc</a></p></section>
    <h2>Lộ trình</h2><div class="row">${road}</div>
    <h2>Nghe ${esc(l.name)} theo cấp</h2><div id="prog-videos"><p class="muted">Đang tải…</p></div>`,
    bind(el) {
      Promise.all([loadVideoManifest(), loadVideos(lang, CURRENT_VIDEO_LEVEL[lang])]).then(([manifest, vs]) => {
        const n = el.querySelector('#prog-videos');
        if (!n) return;
        const counts = VIDEO_LEVELS[lang].map(lv =>
          `<span class="badge">${String(lv).replace(/^HSK(\d)$/, 'HSK $1')}: ${manifest.levels?.[lang]?.[lv]?.count ?? 0}</span>`).join(' ');
        n.innerHTML = `<p class="chiprow">${counts}</p><h3>Gợi ý cấp hiện tại</h3><div class="row">${vs.slice(0, 12).map(videoCard).join('')}</div>`;
      });
    } };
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
