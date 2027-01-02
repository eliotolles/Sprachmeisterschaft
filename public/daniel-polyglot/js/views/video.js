import { S, esc, save, addMinutes, toast, srsAdd, saveVideoProgress, videoProgress } from '../store.js';
import { LANGS, LESSONS, VIDEO_LEVELS, CURRENT_VIDEO_LEVEL, loadVideoManifest, loadVideos, loadVideoById, fmtTime, speak } from '../lessons.js';
import { skillsState, saveSkills, recorderHtml, bindRecorder, transcriptScore } from './skills.js';
import { videoCard } from './home.js';
import { clickable } from './lesson.js';

const levelLabel = level => String(level || '').replace(/^HSK(\d)$/, 'HSK $1');
const durationBucket = v => !v.durationSec ? 'unknown' : v.durationSec < 300 ? 'short' : v.durationSec < 900 ? 'medium' : 'long';
const hasCaptions = v => Array.isArray(v.captionLanguages) && v.captionLanguages.length > 0;

// Trang Nghe: nghe bằng video nhúng phân cấp (không có mục Video riêng).
export function listenLibraryView() {
  const initialLang = S().lang || 'de';
  return {
    html: `<section class="hero"><div class="eyebrow">Nghe · Video nhúng phân cấp theo giáo trình</div>
      <h1>Nghe bằng video theo cấp độ</h1>
      <p id="video-summary">Đang tải mục lục thư viện nghe…</p>
      <div class="chiprow" role="group" aria-label="Ngôn ngữ">
        ${Object.values(LANGS).map(l => `<button class="chip" type="button" data-lang="${l.code}" aria-pressed="${l.code === initialLang}">${esc(l.native)}</button>`).join('')}
      </div>
      <div class="chiprow" id="level-chips" role="group" aria-label="Cấp độ"></div>
      <div class="video-filters">
        <label>Tìm kiếm<input id="video-search" type="search" placeholder="Tiêu đề, kênh, chủ đề…"></label>
        <label>Chủ đề<select id="video-topic"><option value="">Tất cả chủ đề</option></select></label>
        <label>Thời lượng<select id="video-duration"><option value="">Mọi thời lượng</option><option value="short">Dưới 5 phút</option><option value="medium">5–15 phút</option><option value="long">Trên 15 phút</option><option value="unknown">Chưa rõ</option></select></label>
        <label>Phụ đề<select id="video-caption"><option value="">Mọi video</option><option value="yes">Có metadata phụ đề</option><option value="unknown">Chưa rõ phụ đề</option></select></label>
        <label>Tốc độ nói<select id="video-speech"><option value="">Mọi tốc độ</option><option value="slow">Chậm</option><option value="medium">Vừa</option><option value="natural">Tự nhiên</option><option value="fast">Nhanh</option><option value="unknown">Chưa rõ</option></select></label>
        <label>Sắp xếp<select id="video-sort"><option value="curriculum">Theo giáo trình</option><option value="easy">Dễ → khó</option><option value="hard">Khó → dễ</option><option value="short">Ngắn → dài</option><option value="long">Dài → ngắn</option></select></label>
      </div>
    </section>
    <div id="continue-watching"></div>
    <div id="lib"><p class="muted">Đang tải video nghe…</p></div>
    <section class="card"><h2>Podcast / audio bài học (TTS)</h2>
      <p class="muted small">Nghe hội thoại + câu lõi của bài starter bằng giọng TTS trên máy — dùng khi không xem được video. TTS không phải giọng người thật.</p>
      <div id="podcast-area"></div></section>
    <section class="card"><h2>Nhập video nghe của anh</h2>
      <p class="muted small">Dán link YouTube; video lưu trên máy này và mở trong trình phát Nghe như video thư viện (nhúng có thể bị chủ video chặn).</p>
      <label>Link YouTube<input id="imp-video-url" type="url" placeholder="https://www.youtube.com/watch?v=… hoặc youtu.be/…"></label>
      <label>Tiêu đề (tuỳ chọn)<input id="imp-video-title" placeholder="Tên bài nghe"></label>
      <button class="btn small" type="button" id="imp-video-btn">Thêm vào thư viện Nghe</button>
      <span class="muted small" id="imp-video-status" role="status"></span>
      <div id="imported-videos"></div></section>`,
    bind(el) {
      let lang = initialLang;
      let level = CURRENT_VIDEO_LEVEL[lang];
      let videos = [];
      let manifest = null;
      const lib = el.querySelector('#lib');
      const summary = el.querySelector('#video-summary');
      const levelChips = el.querySelector('#level-chips');
      const topicSel = el.querySelector('#video-topic');

      const drawContinue = () => {
        const entries = Object.entries(S().videoProgress || {})
          .filter(([, p]) => p.seconds > 10 && !p.completed)
          .sort((a, b) => String(b[1].lastAt).localeCompare(String(a[1].lastAt))).slice(0, 8);
        const box = el.querySelector('#continue-watching');
        box.innerHTML = entries.length ? `<h2>Tiếp tục nghe</h2><div class="row">${entries.map(([id, p]) =>
          `<a class="vcard" href="#/listen/${esc(id)}"><img loading="lazy" alt="" src="https://i.ytimg.com/vi/${esc(id)}/hqdefault.jpg">
           <div class="pad"><span class="badge">Đã nghe tới ${fmtTime(p.seconds)}</span><h3>${esc(p.title || id)}</h3>
           <p class="muted small">${esc(LANGS[p.lang]?.name || '')} · ${esc(levelLabel(p.level))}</p></div></a>`).join('')}</div>` : '';
      };

      const filtered = () => {
        const q = el.querySelector('#video-search').value.trim().toLowerCase();
        const topic = topicSel.value;
        const dur = el.querySelector('#video-duration').value;
        const cap = el.querySelector('#video-caption').value;
        const speech = el.querySelector('#video-speech').value;
        const sort = el.querySelector('#video-sort').value;
        let out = videos.filter(v =>
          (!q || `${v.title} ${v.channel || ''} ${v.topic || ''}`.toLowerCase().includes(q)) &&
          (!topic || v.topic === topic) &&
          (!dur || durationBucket(v) === dur) &&
          (!cap || (cap === 'yes' ? hasCaptions(v) : !hasCaptions(v))) &&
          (!speech || (v.speechRate || 'unknown') === speech));
        if (sort === 'easy') out.sort((a, b) => (a.difficultyScore ?? 99) - (b.difficultyScore ?? 99));
        if (sort === 'hard') out.sort((a, b) => (b.difficultyScore ?? -1) - (a.difficultyScore ?? -1));
        if (sort === 'short') out.sort((a, b) => (a.durationSec || 1e9) - (b.durationSec || 1e9));
        if (sort === 'long') out.sort((a, b) => (b.durationSec || 0) - (a.durationSec || 0));
        return out;
      };

      const draw = () => {
        const out = filtered();
        const byTopic = new Map();
        for (const v of out) {
          const key = v.topic || 'Chủ đề khác';
          if (!byTopic.has(key)) byTopic.set(key, []);
          byTopic.get(key).push(v);
        }
        lib.innerHTML = out.length ? [...byTopic.entries()].map(([topic, vs]) =>
          `<section><h2>${esc(levelLabel(level))} · ${esc(topic)} <span class="muted small">(${vs.length} video nghe)</span></h2>
           <div class="row">${vs.map(videoCard).join('')}</div></section>`).join('')
          : '<div class="notice">Không có video nghe khớp bộ lọc này. Thử bỏ bớt điều kiện hoặc chọn cấp khác.</div>';
      };

      const loadLevel = async () => {
        lib.innerHTML = '<p class="muted">Đang tải video nghe…</p>';
        videos = await loadVideos(lang, level);
        const topics = [...new Set(videos.map(v => v.topic).filter(Boolean))];
        topicSel.innerHTML = '<option value="">Tất cả chủ đề</option>' + topics.map(t => `<option>${esc(t)}</option>`).join('');
        const total = manifest?.total || 0;
        const langTotal = manifest?.counts?.[lang] || videos.length;
        summary.textContent = `Thư viện Nghe hiện có ${total} video đã kiểm tra metadata/embed; ${LANGS[lang].name} có ${langTotal}. ` +
          `Đang nghe ${levelLabel(level)}: ${videos.length} video. Bấm để phát nhúng trực tiếp trong Daniel PolyGlot — đây là phần Nghe, không có mục Video riêng.`;
        drawContinue();
        draw();
      };

      const drawLevels = () => {
        levelChips.innerHTML = VIDEO_LEVELS[lang].map(lv => {
          const count = manifest?.levels?.[lang]?.[lv]?.count;
          return `<button class="chip" type="button" data-level="${lv}" aria-pressed="${lv === level}">${levelLabel(lv)}${count == null ? '' : ` · ${count}`}</button>`;
        }).join('');
        levelChips.querySelectorAll('[data-level]').forEach(b => b.onclick = () => {
          level = b.dataset.level;
          levelChips.querySelectorAll('[data-level]').forEach(x => x.setAttribute('aria-pressed', x === b));
          loadLevel();
        });
      };

      el.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => {
        lang = b.dataset.lang;
        S().lang = lang; save();
        document.body.dataset.lang = lang;
        level = CURRENT_VIDEO_LEVEL[lang];
        el.querySelectorAll('[data-lang]').forEach(x => x.setAttribute('aria-pressed', x === b));
        drawLevels();
        loadLevel();
      });
      ['#video-search', '#video-topic', '#video-duration', '#video-caption', '#video-speech', '#video-sort']
        .forEach(sel => el.querySelector(sel).addEventListener('input', draw));

      const drawPodcast = () => {
        const L = LESSONS[lang];
        const lines = [...L.conversation.map(t => t.text), ...L.core.map(c => lang === 'zh' ? c.zh : c[lang]).filter(Boolean)];
        el.querySelector('#podcast-area').innerHTML = `
          <p><strong>${esc(L.titleVi)}</strong> · ${lines.length} câu</p>
          <p><button class="btn small" type="button" id="pod-play">▶ Nghe toàn bộ</button>
          <button class="btn small ghost" type="button" id="pod-stop">Dừng</button>
          <label style="display:inline-grid">Tốc độ<select id="pod-rate"><option>0.75</option><option selected>0.92</option><option>1.1</option></select></label></p>
          ${lines.slice(0, 12).map(t => `<p class="small ${lang === 'zh' ? 'zh' : ''}">${clickable(t, lang)}
            <button class="btn small ghost" type="button" data-speak="${esc(t)}" data-speak-lang="${lang}">▶</button></p>`).join('')}`;
        el.querySelector('#pod-play').onclick = () => {
          if (!('speechSynthesis' in window)) { toast('Trình duyệt không hỗ trợ TTS.'); return; }
          speechSynthesis.cancel();
          const rate = Number(el.querySelector('#pod-rate').value);
          lines.forEach(t => { const u = new SpeechSynthesisUtterance(t);
            u.lang = LANGS[lang].speech; u.rate = rate; speechSynthesis.speak(u); });
          addMinutes(lang, 8, 'listening');
        };
        el.querySelector('#pod-stop').onclick = () => speechSynthesis?.cancel();
      };
      const drawImported = () => {
        const mine = skillsState().importedVideos;
        el.querySelector('#imported-videos').innerHTML = mine.length
          ? `<h3>Video anh đã nhập (${mine.length})</h3><div class="row">${mine.map(v =>
            `<a class="vcard" href="#/listen/${esc(v.id)}"><img loading="lazy" alt="" src="https://i.ytimg.com/vi/${esc(v.id)}/hqdefault.jpg">
             <div class="pad"><span class="badge">${esc(LANGS[v.lang]?.name || '')} · Bài nhập</span><h3>${esc(v.title)}</h3></div></a>`).join('')}</div>`
          : '';
      };
      el.querySelector('#imp-video-btn').onclick = () => {
        const url = el.querySelector('#imp-video-url').value.trim();
        const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/) || url.match(/^([\w-]{11})$/);
        const status = el.querySelector('#imp-video-status');
        if (!m) { status.textContent = 'Link chưa đúng dạng YouTube — kiểm tra lại giúp em.'; return; }
        const id = m[1];
        if (skillsState().importedVideos.some(v => v.id === id)) { status.textContent = 'Video này đã có trong danh sách nhập.'; return; }
        skillsState().importedVideos.unshift({ id, lang, title: el.querySelector('#imp-video-title').value.trim() || `Bài nghe nhập ${id}`, at: new Date().toISOString() });
        saveSkills(); drawImported();
        status.innerHTML = `Đã thêm. <a href="#/listen/${esc(id)}">Nghe ngay</a>`;
      };
      loadVideoManifest().then(m => { manifest = m; drawLevels(); loadLevel(); drawPodcast(); drawImported(); });
      el.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => { drawPodcast(); }));
    }
  };
}

let ytApiPromise = null;
function loadYtApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = reject; document.head.append(s);
    setTimeout(() => window.YT?.Player ? resolve(window.YT) : reject(new Error('YT API timeout')), 8000);
  });
  return ytApiPromise;
}

export function listenPlayerView(id) {
  return {
    html: `<div id="player-root"><p class="muted">Đang tải bài nghe…</p></div>`,
    bind(el, ctx) {
      loadVideoById(id).then(async found => {
        const imported = skillsState().importedVideos.find(x => x.id === id);
        const v = found || (imported ? { id, title: imported.title, lang: imported.lang, level: 'Bài nhập',
          topic: 'Video anh nhập', channel: 'YouTube (bài nhập)', durationSec: null, captionLanguages: [],
          embedStatus: 'chưa kiểm chứng (bài nhập)', companion: [], cues: [] } : null);
        const root = el.querySelector('#player-root');
        if (!v) { root.innerHTML = '<div class="notice err">Không tìm thấy video nghe này trong thư viện. <a href="#/listen">Về thư viện Nghe</a></div>'; return; }
        document.body.dataset.lang = v.lang;
        const saved = videoProgress(v.id);
        root.innerHTML = `
        <section class="hero" style="padding-top:.5rem"><div class="eyebrow">${esc(LANGS[v.lang].name)} · ${esc(levelLabel(v.level))} · ${esc(v.topic || '')}</div>
          <h1 style="font-size:clamp(1.5rem,3.4vw,2.3rem)">${esc(v.title)}</h1>
          <p class="muted">${esc(v.channel || 'YouTube')}${v.durationSec ? ` · ${fmtTime(v.durationSec)}` : ''} · Embed: ${esc(v.embedStatus || 'chưa rõ')} · Phụ đề: ${hasCaptions(v) ? esc(v.captionLanguages.join(', ')) : 'chưa rõ metadata, bật CC trong player nếu có'}</p>
          ${v.levelReason ? `<p class="small muted">Lý do xếp cấp: ${esc(v.levelReason)}</p>` : ''}</section>
        <div class="player-wrap"><div id="yt-slot" style="width:100%;height:100%"></div></div>
        <p class="small muted" id="player-status" role="status">Đang kết nối trình phát YouTube…</p>
        <div class="card"><h2>Điều khiển luyện nghe</h2>
          <div class="chiprow" role="group" aria-label="Tốc độ">
            ${[0.5, 0.75, 1, 1.25, 1.5].map(r => `<button class="chip" type="button" data-rate="${r}" aria-pressed="${r === 1}">${r}×</button>`).join('')}
            <button class="chip" type="button" id="seek-back">−10 giây</button>
            <button class="chip" type="button" id="seek-forward">+10 giây</button>
            ${saved?.seconds > 10 ? `<button class="chip" type="button" id="resume">Xem tiếp từ ${fmtTime(saved.seconds)}</button>` : ''}
          </div>
          <div class="chiprow">
            <button class="chip" type="button" id="set-a">Đặt điểm A</button>
            <button class="chip" type="button" id="set-b">Đặt điểm B</button>
            <button class="chip" type="button" id="loop-toggle" aria-pressed="false">Lặp A–B: tắt</button>
            <button class="chip" type="button" id="bookmark">Đánh dấu đoạn khó</button>
            <span class="muted small" id="ab-label">A — · B —</span>
          </div>
          <p class="small muted">Thụ đắc: lần 1 xem không dừng; lần 2 lặp A–B đoạn khó và shadowing; chỉ tra từ gây tắc. Panel câu nằm ngoài player, không che phụ đề gốc.</p>
        </div>
        <div class="grid2">
          <section class="card"><h2>Mốc chương / câu có timestamp</h2>
            ${v.cues?.length ? v.cues.map(c => `<button class="cue" type="button" data-seek="${c.t}"><time>${fmtTime(c.t)}</time><span>${esc(c.text)}</span></button>`).join('')
              : '<p class="muted">Chưa có mốc chương đã kiểm chứng. Dùng phụ đề gốc CC trong trình phát; Daniel không hiển thị transcript giả.</p>'}
            <h3>Đào câu thủ công</h3>
            <label>Câu anh nghe được<textarea id="mine-text" placeholder="Gõ/dán câu nghe được tại thời điểm hiện tại…"></textarea></label>
            <button class="btn small" type="button" id="mine-save">Lưu câu vào SRS</button>
            <button class="btn small ghost" type="button" id="mine-winner">Nhờ Winner giải thích</button>
            <div id="mined-list"></div>
          </section>
          <section class="card"><h2>Câu luyện kèm bài</h2>
            <p class="small muted">Bấm từ để tra, bấm ▶ để nghe mẫu. Đây là câu Daniel biên soạn theo chủ đề, không giả danh phụ đề gốc.</p>
            ${(v.companion || []).length ? v.companion.map(s => `<p class="${v.lang === 'zh' ? 'zh' : ''}">${clickable(s, v.lang)}
              <button class="btn small ghost" type="button" data-speak="${esc(s)}" data-speak-lang="${v.lang}">▶</button>
              <button class="btn small ghost" type="button" data-save-sentence="${esc(s)}">+ SRS</button></p>`).join('')
              : '<p class="muted">Video này chưa có câu luyện biên soạn riêng; dùng đào câu thủ công ở cột bên.</p>'}
            <button class="btn small" type="button" id="mark-watched">Đánh dấu đã nghe xong</button>
            <button class="btn small ghost" type="button" id="ask-winner">Hỏi Winner về bài nghe này</button>
          </section>
        </div>
        <section class="card"><h2>Nghe chép · Đục lỗ · Shadowing</h2>
          <p class="muted small">Câu luyện lấy từ câu biên soạn kèm bài${(v.companion || []).length ? "" : " — video này chưa có, anh gõ câu mục tiêu ở ô dưới"}.
          Nghe chép: phát video/câu mẫu rồi gõ lại. Đục lỗ: điền từ bị ẩn.</p>
          <label>Câu mục tiêu<input id="dict-target" value="${esc((v.companion || [])[0] || "")}"></label>
          <p><button class="btn small ghost" type="button" id="dict-play">▶ Nghe câu mẫu (TTS)</button>
          <button class="btn small ghost" type="button" id="cloze-make">Tạo bài đục lỗ</button></p>
          <div id="cloze-area"></div>
          <label>Nghe chép — gõ lại câu anh nghe được<textarea id="dict-input"></textarea></label>
          <button class="btn small" type="button" id="dict-check">Kiểm tra nghe chép</button>
          <p class="small" id="dict-fb" role="status"></p>
          <h3>Shadowing câu mục tiêu</h3>
          <div id="shadow-rec">${recorderHtml("shadow-rec", (v.companion || [])[0] || "")}</div>
          <p><button class="btn small ghost" type="button" id="podcast-mode" aria-pressed="false">Chế độ podcast (ẩn hình, chỉ nghe)</button></p>
        </section>
        <p><a href="#/listen">← Thư viện Nghe</a> · <a href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener">Mở trên YouTube nếu nhúng bị chặn</a></p>`;

        const status = root.querySelector('#player-status');
        let player = null, A = null, B = null, looping = false, timer = null, progressTimer = null;
        const persist = completed => {
          if (!player?.getCurrentTime) return;
          saveVideoProgress(v.id, {
            title: v.title, lang: v.lang, level: v.level,
            seconds: Math.floor(player.getCurrentTime() || 0),
            duration: Math.floor(player.getDuration?.() || v.durationSec || 0),
            completed: !!completed,
          });
        };
        const fallback = why => {
          const slot = root.querySelector('#yt-slot');
          const frame = document.createElement('iframe');
          frame.title = v.title; frame.id = 'yt-slot';
          frame.src = `https://www.youtube-nocookie.com/embed/${v.id}?rel=0`;
          frame.allow = 'accelerometer; autoplay; encrypted-media; picture-in-picture';
          frame.allowFullscreen = true; frame.referrerPolicy = 'strict-origin-when-cross-origin';
          slot.replaceWith(frame); player = null;
          status.textContent = `Trình phát cơ bản (youtube-nocookie). ${why} Điều khiển A–B/tốc độ cần YouTube IFrame API.`;
        };
        try {
          const YT = await loadYtApi();
          player = new YT.Player('yt-slot', {
            host: 'https://www.youtube-nocookie.com', videoId: v.id,
            playerVars: { rel: 0, modestbranding: 1, playsinline: 1, cc_load_policy: 1 },
            events: {
              onReady: () => {
                status.textContent = 'Sẵn sàng. Bấm phát trong trình phát; phụ đề gốc bật bằng nút CC nếu video có.';
                progressTimer = setInterval(() => persist(false), 5000);
              },
              onStateChange: e => { if (e.data === YT.PlayerState.ENDED) persist(true); },
              onError: e => fallback(`YouTube báo lỗi phát/nhúng (mã ${e.data}).`),
            },
          });
        } catch { fallback('Không tải được YouTube IFrame API (mạng/chặn script).'); }

        const needPlayer = () => {
          if (!player?.getCurrentTime) { toast('Trình phát API chưa sẵn sàng.'); return false; }
          return true;
        };
        root.querySelectorAll('[data-rate]').forEach(b => b.onclick = () => {
          if (!needPlayer()) return;
          player.setPlaybackRate(Number(b.dataset.rate));
          root.querySelectorAll('[data-rate]').forEach(x => x.setAttribute('aria-pressed', x === b));
        });
        root.querySelector('#seek-back').onclick = () => needPlayer() && player.seekTo(Math.max(0, player.getCurrentTime() - 10), true);
        root.querySelector('#seek-forward').onclick = () => needPlayer() && player.seekTo(player.getCurrentTime() + 10, true);
        root.querySelector('#resume')?.addEventListener('click', () => needPlayer() && (player.seekTo(saved.seconds, true), player.playVideo()));
        root.querySelectorAll('[data-seek]').forEach(b => b.onclick = () => { if (needPlayer()) { player.seekTo(Number(b.dataset.seek), true); player.playVideo(); } });
        const abLabel = () => root.querySelector('#ab-label').textContent = `A ${A === null ? '—' : fmtTime(A)} · B ${B === null ? '—' : fmtTime(B)}`;
        root.querySelector('#set-a').onclick = () => { if (needPlayer()) { A = player.getCurrentTime(); abLabel(); } };
        root.querySelector('#set-b').onclick = () => { if (needPlayer()) { B = player.getCurrentTime(); abLabel(); } };
        root.querySelector('#loop-toggle').onclick = e => {
          if (!needPlayer()) return;
          if (A === null || B === null || B <= A) { toast('Đặt A trước B rồi mới bật lặp.'); return; }
          looping = !looping;
          e.currentTarget.textContent = `Lặp A–B: ${looping ? 'bật' : 'tắt'}`;
          e.currentTarget.setAttribute('aria-pressed', looping);
          clearInterval(timer);
          if (looping) {
            player.seekTo(A, true); player.playVideo();
            timer = setInterval(() => { if (player?.getCurrentTime && player.getCurrentTime() >= B) player.seekTo(A, true); }, 300);
          }
        };
        root.querySelector('#bookmark').onclick = () => {
          if (!needPlayer()) return;
          const at = Math.floor(player.getCurrentTime());
          const prev = videoProgress(v.id) || {};
          saveVideoProgress(v.id, { title: v.title, lang: v.lang, level: v.level, bookmarks: [...(prev.bookmarks || []), at] });
          toast(`Đã đánh dấu đoạn khó tại ${fmtTime(at)}.`);
        };
        const drawMined = () => {
          const mined = videoProgress(v.id)?.mined || [];
          root.querySelector('#mined-list').innerHTML = mined.map(m =>
            `<p class="small"><button class="chip" type="button" data-seek="${m.t}">${fmtTime(m.t)}</button> ${esc(m.text)}</p>`).join('');
          root.querySelectorAll('#mined-list [data-seek]').forEach(b => b.onclick = () => needPlayer() && player.seekTo(Number(b.dataset.seek), true));
        };
        drawMined();
        root.querySelector('#mine-save').onclick = () => {
          const text = root.querySelector('#mine-text').value.trim();
          if (!text) { toast('Gõ câu nghe được trước đã anh.'); return; }
          const at = player?.getCurrentTime ? Math.floor(player.getCurrentTime()) : 0;
          const prev = videoProgress(v.id) || {};
          saveVideoProgress(v.id, { title: v.title, lang: v.lang, level: v.level, mined: [...(prev.mined || []), { t: at, text }] });
          srsAdd(`${v.lang}-video-${v.id}-${at}-${text.slice(0, 24)}`, v.lang, text, `${v.title} · ${fmtTime(at)}`);
          root.querySelector('#mine-text').value = '';
          drawMined();
          toast('Đã lưu câu vào SRS.');
        };
        root.querySelector('#mine-winner').onclick = () => {
          const text = root.querySelector('#mine-text').value.trim();
          ctx.openWinner(`Giải thích câu này trong video ${LANGS[v.lang].name} cấp ${levelLabel(v.level)}: “${text || '(anh chưa gõ câu)'}”. Nghĩa, ngữ pháp, collocation, 2 ví dụ kèm nghĩa Việt.`);
        };
        root.querySelectorAll('[data-save-sentence]').forEach(b => b.onclick = () => {
          toast(srsAdd(`${v.lang}-sentence-${b.dataset.saveSentence}`, v.lang, b.dataset.saveSentence, v.title) ? 'Đã lưu vào SRS.' : 'Câu đã có trong SRS.');
        });
        root.querySelector('#ask-winner').onclick = () => ctx.openWinner(
          `Em là Winner. Anh đang xem video ${LANGS[v.lang].name} cấp ${levelLabel(v.level)} chủ đề “${v.topic || ''}”, tiêu đề “${v.title}”. Hãy đặt 5 câu hỏi hiểu, gợi ý shadowing và roleplay ngắn theo chủ đề này. Không bịa transcript của video.`);
        const dictTarget = () => root.querySelector('#dict-target').value.trim();
        root.querySelector('#dict-play').onclick = () => dictTarget() ? speak(dictTarget(), v.lang) : toast('Gõ câu mục tiêu trước đã anh.');
        root.querySelector('#dict-check').onclick = () => {
          const target = dictTarget(), mine = root.querySelector('#dict-input').value.trim();
          if (!target || !mine) { root.querySelector('#dict-fb').textContent = 'Cần cả câu mục tiêu và bài nghe chép.'; return; }
          const score = transcriptScore(target, mine);
          root.querySelector('#dict-fb').innerHTML = `Trùng từ <strong>${score}%</strong>. Câu gốc: <span class="${v.lang === "zh" ? "zh" : ""}">${esc(target)}</span>`;
          addMinutes(v.lang, 3, 'listening');
        };
        root.querySelector('#cloze-make').onclick = () => {
          const target = dictTarget();
          if (!target) { toast('Gõ câu mục tiêu trước đã anh.'); return; }
          const words = target.split(/\s+/);
          const blanks = words.map((w, i) => i % 3 === 2 && w.replace(/[^\p{L}\p{N}]/gu, '').length > 2 ? i : -1).filter(i => i >= 0);
          root.querySelector('#cloze-area').innerHTML = `<p class="${v.lang === "zh" ? "zh" : ""}">${words.map((w, i) => blanks.includes(i) ? `<input data-cloze="${i}" style="width:7em;display:inline-block" autocomplete="off" aria-label="Điền từ ${i + 1}">` : esc(w)).join(" ")}</p>
            <button class="btn small" type="button" id="cloze-check">Kiểm tra đục lỗ</button> <span class="small" id="cloze-fb"></span>`;
          root.querySelector('#cloze-check').onclick = () => {
            let right = 0;
            blanks.forEach(i => { const inp = root.querySelector(`[data-cloze="${i}"]`);
              const ok = inp.value.trim().toLowerCase() === words[i].replace(/[^\p{L}\p{N}'-]/gu, '').toLowerCase();
              inp.style.borderColor = ok ? '#7fc97f' : '#e08a84'; if (ok) right++; });
            root.querySelector('#cloze-fb').textContent = `Đúng ${right}/${blanks.length} chỗ trống.`;
            addMinutes(v.lang, 3, 'listening');
          };
        };
        bindRecorder(root, 'shadow-rec', { lang: v.lang, target: () => dictTarget(),
          onResult: r => { skillsState().pronunciation.push({ lang: v.lang, ...r, at: new Date().toISOString() }); saveSkills(); addMinutes(v.lang, 3, 'speaking'); } });
        root.querySelector('#podcast-mode').onclick = e => {
          const wrap = root.querySelector('.player-wrap');
          const on = wrap.style.display !== 'none';
          wrap.style.display = on ? 'none' : '';
          e.currentTarget.setAttribute('aria-pressed', on);
          e.currentTarget.textContent = on ? 'Hiện hình lại' : 'Chế độ podcast (ẩn hình, chỉ nghe)';
        };
        root.querySelector('#mark-watched').onclick = () => {
          const mins = v.durationSec ? Math.max(1, Math.round(v.durationSec / 60)) : 10;
          addMinutes(v.lang, mins, 'listening');
          saveVideoProgress(v.id, { title: v.title, lang: v.lang, level: v.level, completed: true, seconds: v.durationSec || saved?.seconds || 0 });
          toast(`Đã ghi ${mins} phút nghe.`);
        };
        ctx.onLeave?.(() => { persist(false); clearInterval(timer); clearInterval(progressTimer); });
      });
    }
  };
}

// Back-compat aliases (old imports / deep links).
export const videoLibraryView = listenLibraryView;
export const videoPlayerView = listenPlayerView;
