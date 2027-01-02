// Trang Học / Lộ trình: chọn 3 tiếng, lọc cấp, tìm chủ đề, tải curriculum
// thật từ data/curriculum/{lang}/manifest.json + file cấp lười tải.
// Dataset chưa có thì báo trạng thái thật và vẫn mở được bài starter.
import { S, esc, save, srsDue } from '../store.js';
import { LANGS, LESSONS, CURRICULUM_LEVELS, levelLabel, loadCurriculumManifest, loadCurriculumLevel, loadCurriculumTopic } from '../lessons.js';
import { lessonView } from './lesson.js';
import { placementSuggestion } from './skills.js';

export function learnView(initialLang) {
  const startLang = LANGS[initialLang] ? initialLang : S().lang;
  return {
    html: `<section class="hero"><div class="eyebrow">Học · Lộ trình theo cấp</div>
      <h1>Học theo chủ đề tích hợp</h1>
      <p id="learn-summary">Đang kiểm tra curriculum…</p>
      <div class="chiprow" role="group" aria-label="Ngôn ngữ">
        ${Object.values(LANGS).map(l => `<button class="chip" type="button" data-learn-lang="${l.code}" aria-pressed="${l.code === startLang}">${esc(l.native)}</button>`).join('')}
      </div>
      <div class="chiprow" id="learn-levels" role="group" aria-label="Cấp độ"></div>
      <div class="video-filters">
        <label>Tìm chủ đề<input id="learn-search" type="search" placeholder="Tên chủ đề, tiếng Việt, từ khoá…"></label>
        <label>Trạng thái<select id="learn-state">
          <option value="">Tất cả</option><option value="done">Đã hoàn thành</option>
          <option value="todo">Chưa học</option></select></label>
      </div>
      <p><a class="btn small ghost" href="#/skills/placement">Kiểm tra xếp cấp</a>
      <a class="btn small ghost" href="#/skills">Luyện tập &amp; kỹ năng</a>
      <a class="btn small ghost" href="#/listen">Nghe bằng video</a>
      <a class="btn small ghost" href="#/read">Đọc</a></p>
    </section>
    <div id="learn-body"><p class="muted">Đang tải lộ trình…</p></div>`,
    bind(el) {
      let lang = startLang;
      let level = placementSuggestion(lang);
      let manifest = null;
      let topics = [];
      const body = el.querySelector('#learn-body');
      const summary = el.querySelector('#learn-summary');
      const levelChips = el.querySelector('#learn-levels');

      const topicCard = t => {
        const done = S().progress[lang].lessonsDone.includes(t.id);
        return `<a class="vcard" href="#/topic/${lang}/${encodeURIComponent(t.id)}"><div class="pad">
          <span class="badge">${esc(levelLabel(t.level))}</span>
          ${done ? '<span class="badge">Đã hoàn thành ✓</span>' : ''}
          <h3 class="${lang === 'zh' ? 'zh' : ''}">${esc(t.title)}</h3>
          <p class="muted small">${esc(t.titleVi || '')}</p>
          <p class="small muted">${t.vocab.length} từ/cụm · ${t.core.length} câu lõi · ${t.grammar.length} điểm ngữ pháp · ~${t.minutes} phút</p>
        </div></a>`;
      };
      const starterCard = () => {
        const L = LESSONS[lang];
        const done = S().progress[lang].lessonsDone.includes(L.id);
        return `<a class="vcard" href="#/lesson/${lang}"><div class="pad">
          <span class="badge">Bài starter · ${esc(L.level)}</span>${done ? '<span class="badge">Đã hoàn thành ✓</span>' : ''}
          <h3 class="${lang === 'zh' ? 'zh' : ''}">${esc(L.title)}</h3>
          <p class="muted small">${esc(L.titleVi)}</p>
          <p class="small muted">${L.vocab.length} từ/cụm · ${L.core.length} câu lõi · ~${L.minutes} phút</p></div></a>`;
      };

      const draw = () => {
        const q = el.querySelector('#learn-search').value.trim().toLowerCase();
        const state = el.querySelector('#learn-state').value;
        const doneIds = S().progress[lang].lessonsDone;
        const out = topics.filter(t =>
          (!q || `${t.title} ${t.titleVi} ${t.topic} ${t.goal}`.toLowerCase().includes(q)) &&
          (!state || (state === 'done') === doneIds.includes(t.id)));
        const doneCount = topics.filter(t => doneIds.includes(t.id)).length;
        if (!manifest?.ok) {
          body.innerHTML = `<div class="notice">Curriculum ${esc(LANGS[lang].native)} chưa có trên máy chủ
            (không tải được <code>data/curriculum/${lang}/manifest.json</code>${manifest?.error ? ` — ${esc(manifest.error)}` : ''}).
            App không hiển thị số chủ đề giả; khi dataset được đưa lên, lộ trình sẽ tự hiện tại đây.
            Trong lúc chờ, bài starter dưới đây học đầy đủ được ngay.</div>
            <h2>Bài đang học</h2><div class="row">${starterCard()}</div>`;
          return;
        }
        body.innerHTML = `
          <p class="muted small">Cấp ${esc(levelLabel(level))}: ${topics.length} chủ đề trong dataset · đã hoàn thành ${doneCount}
            · ${srsDue(lang).length} thẻ SRS đến hạn · cấp gợi ý cho anh: ${esc(levelLabel(placementSuggestion(lang)))}</p>
          ${out.length ? `<div class="topic-grid">${out.map(topicCard).join('')}</div>`
            : '<div class="notice">Không có chủ đề khớp tìm kiếm/trạng thái này ở cấp đang chọn.</div>'}
          <h2>Bài starter</h2><div class="row">${starterCard()}</div>`;
      };

      const drawLevels = () => {
        levelChips.innerHTML = CURRICULUM_LEVELS[lang].map(lv => {
          const meta = manifest?.levels.find(l => l.level === lv);
          const count = meta?.count;
          return `<button class="chip" type="button" data-learn-level="${lv}" aria-pressed="${lv === level}">
            ${esc(levelLabel(lv))}${count == null ? '' : ` · ${count}`}${lv === placementSuggestion(lang) ? ' ★' : ''}</button>`;
        }).join('');
        levelChips.querySelectorAll('[data-learn-level]').forEach(b => b.onclick = () => {
          level = b.dataset.learnLevel;
          levelChips.querySelectorAll('[data-learn-level]').forEach(x => x.setAttribute('aria-pressed', x === b));
          loadLevel();
        });
      };

      const loadLevel = async () => {
        body.innerHTML = '<p class="muted">Đang tải chủ đề…</p>';
        topics = manifest?.ok ? await loadCurriculumLevel(lang, level, manifest) : [];
        summary.textContent = manifest?.ok
          ? `Curriculum ${LANGS[lang].native}: ${manifest.levels.length} cấp trong manifest. Đang xem ${levelLabel(level)} (${topics.length} chủ đề tải được). Bấm chủ đề để mở bài tích hợp đầy đủ.`
          : `Lộ trình ${LANGS[lang].native} (${LANGS[lang].level}). Curriculum phân cấp đang chờ dataset; bài starter đã sẵn sàng.`;
        draw();
      };

      const loadLang = async () => {
        S().lang = lang; document.body.dataset.lang = lang; save();
        level = placementSuggestion(lang);
        summary.textContent = 'Đang kiểm tra curriculum…';
        manifest = await loadCurriculumManifest(lang);
        drawLevels();
        loadLevel();
      };

      el.querySelectorAll('[data-learn-lang]').forEach(b => b.onclick = () => {
        lang = b.dataset.learnLang;
        el.querySelectorAll('[data-learn-lang]').forEach(x => x.setAttribute('aria-pressed', x === b));
        loadLang();
      });
      el.querySelector('#learn-search').addEventListener('input', draw);
      el.querySelector('#learn-state').addEventListener('input', draw);
      loadLang();
    },
  };
}

// Bài tích hợp theo topic id từ curriculum.
export function topicView(lang, id) {
  return {
    html: `<div id="topic-root"><p class="muted">Đang tải chủ đề…</p></div>`,
    bind(el, ctx) {
      loadCurriculumTopic(lang, id).then(({ manifest, topic }) => {
        const root = el.querySelector('#topic-root');
        if (!root) return;
        if (!topic) {
          root.innerHTML = `<div class="notice err">Không tìm thấy chủ đề “${esc(id)}” trong curriculum ${esc(LANGS[lang]?.native || lang)}
            ${manifest.ok ? '' : '(manifest chưa tải được — dataset có thể chưa lên máy chủ)'}.
            <a href="#/learn/${lang}">Về lộ trình</a> · <a href="#/lesson/${lang}">Học bài starter</a></div>`;
          return;
        }
        const view = lessonView(lang, topic);
        root.innerHTML = view.html;
        view.bind?.(root, ctx);
      });
    },
  };
}
