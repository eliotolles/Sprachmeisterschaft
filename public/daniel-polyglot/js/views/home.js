import { S, esc, srsDue } from '../store.js';
import { LANGS, LESSONS, VIDEO_LEVELS, CURRENT_VIDEO_LEVEL, levelLabel, loadVideoManifest, loadVideos, loadCurriculumManifest, loadCurriculumLevel, loadReadingLibrary, fmtTime } from '../lessons.js';
import { placementSuggestion, skillsState, streakDays } from './skills.js';
import { currentUser } from '../api.js';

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
const LANG_META = {
  en:{vi:'TIẾNG ANH',native:'English',desc:'Giao tiếp công việc và đời sống',goal:'C2'},
  zh:{vi:'TIẾNG TRUNG',native:'中文',desc:'Từ vựng HSK 3.0 · 10.898 từ',goal:'HSK7'},
  de:{vi:'TIẾNG ĐỨC',native:'Deutsch',desc:'Học từ nền giao tiếp tới C2',goal:'C2'},
};
export function languagePickerView() {
  const st=S();
  const cards=Object.entries(LANG_META).map(([code,m])=>{
    const level=levelLabel(placementSuggestion(code));
    return `<a class="picker-card" data-l="${code}" href="#/dashboard/${code}" aria-label="Học ${esc(m.native)}">
      <div class="picker-card-top"><span class="eyebrow">${m.vi}</span><span class="level-pill">${esc(level)}</span></div>
      <div class="picker-native ${code==='zh'?'zh':''}">${m.native}</div>
      <p>${m.desc}</p>
      <div class="picker-stats"><div><span>◎ MỤC TIÊU</span><strong>${m.goal}</strong></div>
      <div><span>♨ CHUỖI NGÀY</span><strong>${streakDays()} ngày</strong></div></div>
      <span class="picker-continue">Học tiếp →</span></a>`;
  }).join('');
  return {html:`<section class="picker-page">
    <div class="picker-pill">✦ BA NGÔN NGỮ · MỘT LỘ TRÌNH</div>
    <h1>Daniel PolyGlot</h1>
    <p class="picker-sub">Thụ đắc ngôn ngữ theo lộ trình tích hợp: 70% input hiểu<br>được, 20% kể lại và nói viết, 10% ngữ pháp tường minh.</p>
    <div class="picker-grid">${cards}</div>
    <nav class="picker-links" aria-label="Liên kết nhanh">
      <a href="#/progress">Trung tâm tiến độ</a><a href="#/data">Thư viện &amp; nhập liệu</a>
      <a href="#/admin">Quản trị</a><a href="#/settings">Cài đặt</a>
      ${currentUser?'':'<a href="#/auth">Đăng nhập</a>'}
    </nav></section>`};
}
// Dashboard: ONLY selected language, modelled on Base44 screenshot 2.
export function homeView() {
  const lang=LANGS[S().lang]?S().lang:'de', l=LANGS[lang], L=LESSONS[lang], st=S(), p=st.progress[lang];
  const due=srsDue(lang).length, totalCards=Object.values(st.srs).filter(c=>c.lang===lang).length;
  const level=placementSuggestion(lang), meta=LANG_META[lang];
  const dayNo=Math.max(1,p.lessonsDone.length+1);
  return {html:`<section class="dash-head">
      <div><div class="eyebrow">${meta.vi}</div>
      <h1 class="${lang==='zh'?'zh':''}">${meta.native} <span class="dash-level">· ${esc(levelLabel(level))}</span></h1>
      <p>${meta.desc}</p></div>
      <div class="dash-pills"><span class="pill">♨ ${streakDays()} ngày</span><span class="pill">◎ ${meta.goal}</span></div>
    </section>
    <section class="mission-card">
      <div class="mission-main"><div class="eyebrow">NHIỆM VỤ HÔM NAY</div>
        <h2 id="dash-mission-title">Ngày ${dayNo} · ${esc(L.titleVi)}</h2>
        <p id="dash-mission-desc">${L.vocab.length} từ mới, câu lõi, hội thoại và luyện tập cùng chủ đề.</p>
        <div class="mission-actions">
          <a class="btn" id="dash-continue-link" href="#/lesson/${lang}">Học tiếp →</a>
          <a class="btn ghost" href="#/review">◈ Ôn SRS (${due})</a>
          <button class="btn ghost" type="button" data-open-winner>✧ Hỏi Winner</button>
        </div></div>
      <aside class="mission-progress">
        <div class="mission-progress-top"><span>Tiến độ ${esc(levelLabel(level))}</span><span>${p.lessonsDone.length} bài đã xong</span></div>
        <div class="progressbar thin"><i style="width:${Math.min(100,p.lessonsDone.length*5)}%"></i></div>
        <p>Cấp hiện tại ${esc(levelLabel(level))} · hôm nay đã học ${p.minutes} phút</p>
        <div class="mission-stats"><div><span>SRS ĐẾN HẠN</span><strong>${due}</strong></div>
        <div><span>TỔNG THẺ</span><strong>${totalCards}</strong></div></div>
      </aside>
    </section>
    <section class="dash-section"><div class="section-head"><h2>Nghe gợi ý</h2><a href="#/listen">Xem tất cả</a></div>
      <div class="row listen-row" id="home-videos"><p class="muted loading-line">Đang tải…</p></div></section>
    <section class="dash-section"><div class="section-head"><h2>Bài đọc gợi ý</h2><a href="#/read/${lang}">Thư viện đọc</a></div>
      <div class="reading-grid" id="dash-reading"><p class="muted loading-line">Đang tải…</p></div></section>
    <section class="shortcut-grid" aria-label="Lối tắt">
      <a href="#/vocab"><span>＋</span>Từ vựng</a><a href="#/speak"><span>✧</span>Luyện nói</a>
      <a href="#/write"><span>▤</span>Luyện viết</a><a href="#/exam"><span>▣</span>Thi thử</a>
    </section>`,
    bind(el){
      el.querySelector('[data-open-winner]')?.addEventListener('click',()=>document.querySelector('[data-open-winner]')?.click());
      loadCurriculumManifest(lang).then(async manifest=>{
        if(!manifest.ok)return;
        const topics=await loadCurriculumLevel(lang,level,manifest);
        const next=topics.find(t=>!p.lessonsDone.includes(t.id))||topics[0]; if(!next)return;
        const title=el.querySelector('#dash-mission-title'),desc=el.querySelector('#dash-mission-desc'),link=el.querySelector('#dash-continue-link');
        if(title)title.textContent=`Ngày ${dayNo} · ${next.titleVi||next.title}`;
        if(desc)desc.textContent=`${next.vocab.length} từ mới, câu lõi, hội thoại và luyện tập cùng chủ đề.`;
        if(link)link.href=`#/topic/${lang}/${encodeURIComponent(next.id)}`;
      }).catch(()=>{});
      loadReadingLibrary(lang).then(({items})=>{
        const box=el.querySelector('#dash-reading'); if(!box)return;
        const list=items.filter(i=>i.level===level).slice(0,2); const show=list.length?list:items.slice(0,2);
        box.innerHTML=show.length?show.map(item=>`<a class="reading-card" href="#/read/${lang}/${encodeURIComponent(item.id)}">
          <span class="reading-meta">▤ ${esc(levelLabel(item.level))} · ${esc(item.topicTitle||'Bài đọc')}</span>
          <h3 class="${lang==='zh'?'zh':''}">${esc(item.title)}</h3>
          <p>${esc((item.paragraphs?.[0]||'').slice(0,150))}${(item.paragraphs?.[0]||'').length>150?'…':''}</p></a>`).join('')
          :'<p class="muted">Chưa có bài đọc ở cấp này.</p>';
      }).catch(()=>{});
      loadVideos(lang,level).then(vs=>{
        const box=el.querySelector('#home-videos'); if(!box)return;
        box.innerHTML=vs.slice(0,8).map(videoCard).join('')||'<p class="muted">Chưa có video Nghe ở cấp này.</p>';
      }).catch(()=>{});
    }};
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
