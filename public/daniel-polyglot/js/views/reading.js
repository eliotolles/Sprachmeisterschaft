// Trang Đọc: thư viện đọc phân cấp từ curriculum + bài starter + bài nhập
// (URL / dán text / PDF trích text phía client). Audio câu/toàn bài bằng TTS,
// highlight câu đang đọc, tra từ data-word, câu hỏi, tóm tắt/kể lại.
import { S, esc, save, addMinutes, recordError, srsAdd, toast } from '../store.js';
import { LANGS, levelLabel, speak, loadReadingLibrary } from '../lessons.js';
import { clickable } from './lesson.js';
import { skillsState, saveSkills } from './skills.js';

const splitSentences = text => String(text).match(/[^.!?。！？…]+[.!?。！？…]*/g)?.map(s => s.trim()).filter(Boolean) || [text];

function importedItems(lang) {
  return skillsState().importedReadings.filter(r => !lang || r.lang === lang);
}

export function readingView(lang, id) {
  const startLang = LANGS[lang] ? lang : S().lang;
  if (id) return readerDetailView(startLang, id);
  return {
    html: `<section class="hero"><div class="eyebrow">Đọc · Truyện &amp; bài phân cấp</div>
      <h1>Thư viện đọc</h1>
      <p id="read-summary">Đang tải thư viện đọc…</p>
      <div class="chiprow" role="group" aria-label="Ngôn ngữ">
        ${Object.values(LANGS).map(l => `<button class="chip" type="button" data-read-lang="${l.code}" aria-pressed="${l.code === startLang}">${esc(l.native)}</button>`).join('')}
      </div>
      <div class="video-filters">
        <label>Tìm bài đọc<input id="read-search" type="search" placeholder="Tiêu đề, chủ đề…"></label>
        <label>Cấp<select id="read-level"><option value="">Mọi cấp</option></select></label>
      </div></section>
      <div id="read-body"><p class="muted">Đang tải…</p></div>
      <section class="card"><h2>Nhập bài đọc của anh</h2>
        <p class="muted small">Bài nhập lưu trên máy này (local), mở đọc/tra từ/nghe TTS như bài trong thư viện.</p>
        <label>Ngôn ngữ bài nhập<select id="imp-lang">${Object.values(LANGS).map(l =>
          `<option value="${l.code}" ${l.code === startLang ? 'selected' : ''}>${esc(l.native)}</option>`).join('')}</select></label>
        <label>Tiêu đề<input id="imp-title" placeholder="Tiêu đề bài đọc"></label>
        <label>Nhập từ URL<input id="imp-url" type="url" placeholder="https://… (trang phải cho phép CORS; nếu bị chặn, dán text bên dưới)"></label>
        <button class="btn small ghost" type="button" id="imp-url-btn">Tải từ URL</button>
        <label>Hoặc dán text<textarea id="imp-text" placeholder="Dán nội dung bài đọc…"></textarea></label>
        <label>Hoặc chọn file PDF (trích text ngay trên máy)<input id="imp-pdf" type="file" accept="application/pdf,.pdf"></label>
        <p><button class="btn small" type="button" id="imp-save">Lưu bài nhập</button>
        <span class="muted small" id="imp-status" role="status"></span></p>
      </section>`,
    bind(el, ctx) {
      let curLang = startLang, items = [], manifest = null;
      const body = el.querySelector('#read-body');
      const summary = el.querySelector('#read-summary');
      const levelSel = el.querySelector('#read-level');

      const card = it => `<a class="vcard" href="#/read/${it.lang}/${encodeURIComponent(it.id)}"><div class="pad">
        <span class="badge">${esc(LANGS[it.lang].name)} · ${esc(levelLabel(it.level))}</span>
        ${it.kind === 'news' ? '<span class="badge">Báo</span>' : ''}${it.kind === 'imported' ? '<span class="badge">Bài nhập</span>' : ''}
        <h3 class="${it.lang === 'zh' ? 'zh' : ''}">${esc(it.title)}</h3>
        <p class="muted small">${esc(it.topicTitle || '')} · ${it.paragraphs.length} đoạn · ${it.questions?.length || 0} câu hỏi</p>
        <p class="small ${it.lang === 'zh' ? 'zh' : ''}">${esc((it.paragraphs[0] || '').slice(0, 140))}…</p></div></a>`;

      const draw = () => {
        const q = el.querySelector('#read-search').value.trim().toLowerCase();
        const lv = levelSel.value;
        const all = [...items, ...importedItems(curLang)];
        const out = all.filter(it =>
          (!q || `${it.title} ${it.topicTitle || ''}`.toLowerCase().includes(q)) &&
          (!lv || it.level === lv));
        summary.textContent = manifest?.ok
          ? `Thư viện đọc ${LANGS[curLang].native}: ${items.length} bài từ curriculum + ${importedItems(curLang).length} bài nhập. Bấm bài để đọc, nghe TTS và tra từ.`
          : `Curriculum ${LANGS[curLang].native} chưa có trên máy chủ — hiện có bài đọc starter + ${importedItems(curLang).length} bài nhập. App không bịa số bài.`;
        body.innerHTML = out.length ? `<div class="topic-grid">${out.map(card).join('')}</div>`
          : '<div class="notice">Không có bài đọc khớp bộ lọc. Thử cấp khác hoặc nhập bài của anh bên dưới.</div>';
      };
      const load = async () => {
        body.innerHTML = '<p class="muted">Đang tải…</p>';
        const res = await loadReadingLibrary(curLang);
        manifest = res.manifest; items = res.items;
        const levels = [...new Set([...items, ...importedItems(curLang)].map(i => i.level).filter(Boolean))];
        levelSel.innerHTML = '<option value="">Mọi cấp</option>' + levels.map(lv =>
          `<option value="${esc(lv)}">${esc(levelLabel(lv))}</option>`).join('');
        draw();
      };
      el.querySelectorAll('[data-read-lang]').forEach(b => b.onclick = () => {
        curLang = b.dataset.readLang; S().lang = curLang; document.body.dataset.lang = curLang; save();
        el.querySelectorAll('[data-read-lang]').forEach(x => x.setAttribute('aria-pressed', x === b));
        el.querySelector('#imp-lang').value = curLang;
        load();
      });
      el.querySelector('#read-search').addEventListener('input', draw);
      levelSel.addEventListener('input', draw);

      // --- import -----------------------------------------------------------
      const status = el.querySelector('#imp-status');
      const saveImported = (title, text) => {
        const paragraphs = String(text).split(/\n{2,}|\r\n\r\n/).map(p => p.trim()).filter(Boolean);
        if (!paragraphs.length) { status.textContent = 'Chưa có nội dung để lưu.'; return; }
        const item = {
          id: `imported-${Date.now()}`, lang: el.querySelector('#imp-lang').value,
          level: 'Bài nhập', title: title || 'Bài đọc nhập', topicTitle: 'Bài nhập của anh',
          paragraphs, viSummary: '', questions: [], kind: 'imported',
        };
        skillsState().importedReadings.unshift(item); saveSkills();
        status.innerHTML = `Đã lưu. <a href="#/read/${item.lang}/${item.id}">Mở bài ngay</a>`;
        if (item.lang === curLang) draw();
      };
      el.querySelector('#imp-save').onclick = () =>
        saveImported(el.querySelector('#imp-title').value.trim(), el.querySelector('#imp-text').value);
      el.querySelector('#imp-url-btn').onclick = async () => {
        const url = el.querySelector('#imp-url').value.trim();
        if (!url) { status.textContent = 'Dán URL trước đã anh.'; return; }
        status.textContent = 'Đang tải URL…';
        try {
          const r = await fetch(url);
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const html = await r.text();
          const doc = new DOMParser().parseFromString(html, 'text/html');
          doc.querySelectorAll('script,style,nav,header,footer,aside').forEach(n => n.remove());
          const title = el.querySelector('#imp-title').value.trim() || doc.title || url;
          const text = [...doc.querySelectorAll('article p, main p, p')]
            .map(p => p.textContent.trim()).filter(t => t.length > 40).join('\n\n')
            || doc.body?.textContent?.trim() || '';
          if (!text) throw new Error('không trích được đoạn văn nào');
          saveImported(title, text.slice(0, 60000));
        } catch (e) {
          status.textContent = `Không tải được URL (${e.message}). Trang có thể chặn CORS — anh mở trang, copy nội dung rồi dán vào ô text.`;
        }
      };
      el.querySelector('#imp-pdf').onchange = async e => {
        const file = e.target.files?.[0]; if (!file) return;
        status.textContent = `Đang trích text từ PDF “${file.name}” trên máy…`;
        try {
          const text = await extractPdfText(file);
          if (!text.trim()) throw new Error('PDF không có lớp text (có thể là bản scan ảnh — cần OCR, app chưa làm giả)');
          el.querySelector('#imp-title').value = el.querySelector('#imp-title').value || file.name.replace(/\.pdf$/i, '');
          el.querySelector('#imp-text').value = text.slice(0, 60000);
          status.textContent = `Đã trích ${text.length} ký tự. Kiểm tra ô text rồi bấm “Lưu bài nhập”.`;
        } catch (err) {
          status.textContent = `Không trích được PDF: ${err.message}. Kiểm tra mạng (thư viện PDF tải từ CDN) hoặc dán text thủ công.`;
        }
      };
      load();
    },
  };
}

// pdf.js loaded lazily from CDN; extraction runs fully client-side.
async function extractPdfText(file) {
  const base = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.2.67';
  const pdfjs = await import(/* @vite-ignore */ `${base}/pdf.min.mjs`);
  pdfjs.GlobalWorkerOptions.workerSrc = `${base}/pdf.worker.min.mjs`;
  const buf = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: buf }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    pages.push(tc.items.map(it => it.str).join(' '));
  }
  return pages.join('\n\n');
}

function readerDetailView(lang, id) {
  return {
    html: `<div id="reader-root"><p class="muted">Đang tải bài đọc…</p></div>`,
    bind(el, ctx) {
      (async () => {
        const imported = importedItems(lang).find(r => r.id === id);
        let item = imported;
        if (!item) {
          const { items } = await loadReadingLibrary(lang);
          item = items.find(r => r.id === id);
        }
        const root = el.querySelector('#reader-root');
        if (!root) return;
        if (!item) {
          root.innerHTML = `<div class="notice err">Không tìm thấy bài đọc này. <a href="#/read/${lang}">Về thư viện đọc</a></div>`;
          return;
        }
        document.body.dataset.lang = lang;
        const sentences = item.paragraphs.flatMap(p => splitSentences(p));
        root.innerHTML = `
        <section class="hero"><div class="eyebrow">Đọc · ${esc(LANGS[lang].native)} · ${esc(levelLabel(item.level))}</div>
          <h1 class="${lang === 'zh' ? 'zh' : ''}">${esc(item.title)}</h1>
          <p>Bấm bất kỳ từ/chữ nào để tra ngay, bôi đen cụm để tra cả cụm. Bấm ▶ cạnh câu để nghe từng câu.</p>
          <div class="chiprow">
            <button class="chip" type="button" data-toggle="hideVi" aria-pressed="${S().hideVi}">${S().hideVi ? 'Hiện tiếng Việt' : 'Ẩn tiếng Việt'}</button>
            ${lang === 'zh' ? `<button class="chip" type="button" data-toggle="hidePinyin" aria-pressed="${S().hidePinyin}">${S().hidePinyin ? 'Hiện pinyin' : 'Ẩn pinyin'}</button>` : ''}
            <button class="chip" type="button" id="read-all">▶ Nghe toàn bài (TTS, highlight từng câu)</button>
            <button class="chip" type="button" id="read-stop">Dừng đọc</button>
          </div></section>
        <article class="card"><div class="reader ${lang === 'zh' ? 'zh' : ''}" id="reader-text">
          ${item.paragraphs.map(p => `<p>${splitSentences(p).map(s =>
            `<span class="sent" data-sent="${esc(s)}">${clickable(s, lang)}
             <button class="btn small ghost sent-play" type="button" data-speak="${esc(s)}" data-speak-lang="${lang}" aria-label="Nghe câu">▶</button></span>`).join(' ')}</p>`).join('')}
          </div>
          ${item.pinyin && !S().hidePinyin ? `<p class="pinyin">${esc(item.pinyin)}</p>` : ''}
          ${S().hideVi || !item.viSummary ? '' : `<p class="muted"><strong>Tóm tắt:</strong> ${esc(item.viSummary)}</p>`}
        </article>
        ${item.questions?.length ? `<section class="card"><h2>Câu hỏi hiểu bài</h2><div id="read-quiz">
          ${item.questions.map((q, i) => q.open || !q.options?.length
            ? `<div style="margin:.8rem 0"><p><strong>${i + 1}.</strong> ${esc(q.q)}</p>
               <button class="btn small ghost" type="button" data-reveal="${i}">Hiện đáp án gợi ý</button>
               <p class="small muted" data-answer="${i}" hidden>${esc(q.explain || '')}</p></div>`
            : `<fieldset data-rq="${i}" style="border:0;padding:0;margin:.8rem 0">
            <legend><strong>${i + 1}.</strong> ${esc(q.q)}</legend>
            ${q.options.map((o, j) => `<label style="display:flex;gap:.5rem"><input type="radio" name="rq-${i}" value="${j}" style="width:auto"> ${esc(o)}</label>`).join('')}
            <p class="small" data-feedback role="status"></p></fieldset>`).join('')}
          <button class="btn small" type="button" id="read-check">Kiểm tra</button></div></section>` : ''}
        <section class="card"><h2>Tóm tắt / kể lại</h2>
          <p class="muted small">Viết lại ý chính bằng ${esc(LANGS[lang].name)} (3–5 câu). App kiểm tra độ phủ từ khoá của bài; Winner chữa chi tiết khi đăng nhập.</p>
          <textarea id="retell" placeholder="Kể lại bài đọc…"></textarea>
          <p class="small" id="retell-fb" role="status"></p>
          <button class="btn small" type="button" id="retell-check">Kiểm tra độ phủ ý</button>
          <button class="btn small ghost" type="button" id="retell-winner">Nhờ Winner chữa</button>
          <button class="btn small ghost" type="button" id="retell-srs">Lưu câu hay vào SRS</button>
        </section>
        <p><a href="#/read/${lang}">← Thư viện đọc</a> · <a href="#/listen">Nghe bằng video</a> · <a href="#/learn/${lang}">Lộ trình học</a></p>`;

        root.querySelectorAll('[data-toggle]').forEach(b => b.onclick = () => {
          S()[b.dataset.toggle] = !S()[b.dataset.toggle];
          save();
          ctx.rerender();
        });
        const sentEls = [...root.querySelectorAll('.sent')];
        root.querySelector('#read-all').onclick = () => {
          if (!('speechSynthesis' in window)) { toast('Trình duyệt không hỗ trợ TTS.'); return; }
          speechSynthesis.cancel();
          sentEls.forEach((sEl, i) => {
            const u = new SpeechSynthesisUtterance(sEl.dataset.sent);
            u.lang = LANGS[lang].speech; u.rate = 0.92;
            const v = speechSynthesis.getVoices().find(v2 => v2.lang?.toLowerCase().startsWith(u.lang.slice(0, 2)));
            if (v) u.voice = v;
            u.onstart = () => { sentEls.forEach(x => x.classList.remove('reading-now')); sEl.classList.add('reading-now'); };
            u.onend = () => sEl.classList.remove('reading-now');
            speechSynthesis.speak(u);
          });
          addMinutes(lang, Math.max(2, Math.round(sentences.length / 4)), 'reading');
        };
        root.querySelector('#read-stop').onclick = () => {
          speechSynthesis?.cancel();
          sentEls.forEach(x => x.classList.remove('reading-now'));
        };
        ctx.onLeave?.(() => speechSynthesis?.cancel());
        root.querySelectorAll('[data-reveal]').forEach(b => b.onclick = () => {
          root.querySelector(`[data-answer="${b.dataset.reveal}"]`).hidden = false; b.hidden = true;
        });
        root.querySelector('#read-check')?.addEventListener('click', () => {
          let right = 0;
          item.questions.forEach((q, i) => {
            const fs = root.querySelector(`[data-rq="${i}"]`); if (!fs) return;
            const picked = fs.querySelector('input:checked');
            const fb = fs.querySelector('[data-feedback]');
            if (!picked) { fb.innerHTML = '<span class="bad">Chưa chọn.</span>'; return; }
            const ok = Number(picked.value) === q.answer;
            if (ok) right++; else recordError(lang, q.q, q.options[Number(picked.value)], q.options[q.answer]);
            fb.innerHTML = ok ? `<span class="ok">Đúng.</span> ${esc(q.explain || '')}`
              : `<span class="bad">Đáp án: ${esc(q.options[q.answer])}.</span> ${esc(q.explain || '')}`;
          });
          addMinutes(lang, 4, 'reading');
          toast(`Đọc hiểu: đúng ${right}/${item.questions.filter(q => q.options?.length > 1).length} câu trắc nghiệm.`);
        });
        const retell = root.querySelector('#retell');
        root.querySelector('#retell-check').onclick = () => {
          const text = retell.value.trim();
          if (!text) { root.querySelector('#retell-fb').textContent = 'Viết kể lại trước đã anh.'; return; }
          const keywords = [...new Set(item.paragraphs.join(' ').toLowerCase()
            .replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 3))].slice(0, 60);
          const mine = new Set(text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/));
          const covered = keywords.filter(w => mine.has(w));
          root.querySelector('#retell-fb').innerHTML =
            `Độ phủ từ khoá của bài: <strong>${keywords.length ? Math.round(100 * covered.length / keywords.length) : 0}%</strong>
             (${covered.length}/${keywords.length} từ khoá chính). Đây là kiểm tra độ phủ ý, không phải chấm ngữ pháp.`;
          addMinutes(lang, 5, 'writing');
        };
        root.querySelector('#retell-winner').onclick = () => ctx.openWinner(
          `Chữa bài kể lại ${LANGS[lang].name} sau đây dựa trên bài đọc “${item.title}”. Chỉ lỗi, sửa từng câu, giải thích tiếng Việt:\n${retell.value || '(chưa viết)'}`);
        root.querySelector('#retell-srs').onclick = () => {
          const best = sentences.slice().sort((a, b) => b.length - a.length)[0];
          if (!best) return;
          toast(srsAdd(`${lang}-reading-${item.id}`, lang, best, item.title) ? 'Đã lưu câu vào SRS.' : 'Câu đã có trong SRS.');
        };
      })();
    },
  };
}
