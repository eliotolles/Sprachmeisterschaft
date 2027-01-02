import { esc, addMinutes, toast } from '../store.js';
import { LANGS, loadVideos, fmtTime } from '../lessons.js';
import { videoCard } from './home.js';
import { clickable } from './lesson.js';

export function videoLibraryView() {
  return { html: `<section class="hero"><div class="eyebrow">Thư viện video nhúng</div><h1>Video theo cấp độ</h1>
    <p>Phát trực tiếp trong Daniel PolyGlot qua YouTube (youtube-nocookie). ID đã kiểm chứng qua tìm kiếm công khai;
    quyền nhúng và phụ đề gốc cần xác nhận trên thiết bị thật — video nào bị chặn nhúng sẽ hiện đường mở ngoài, không để anh bấm vào mới biết lỗi.</p>
    <div class="chiprow" role="group" aria-label="Lọc ngôn ngữ">
      ${[['all', 'Tất cả'], ['en', 'English'], ['zh', '中文'], ['de', 'Deutsch']].map(([k, n], i) =>
        `<button class="chip" type="button" data-filter="${k}" aria-pressed="${i === 0}">${n}</button>`).join('')}
    </div></section><div id="lib"></div>`,
    bind(el) {
      loadVideos().then(vs => {
        const lib = el.querySelector('#lib');
        const draw = f => { lib.innerHTML = `<div class="row" style="flex-wrap:wrap;overflow:visible">${
          vs.filter(v => f === 'all' || v.lang === f).map(videoCard).join('')}</div>`; };
        draw('all');
        el.querySelectorAll('[data-filter]').forEach(b => b.onclick = () => {
          el.querySelectorAll('[data-filter]').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(b.dataset.filter); });
      });
    } };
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

export function videoPlayerView(id) {
  return { html: `<div id="player-root"><p class="muted">Đang tải video…</p></div>`,
    bind(el, ctx) {
      loadVideos().then(async vs => {
        const v = vs.find(x => x.id === id);
        const root = el.querySelector('#player-root');
        if (!v) { root.innerHTML = '<div class="notice err">Không tìm thấy video này trong thư viện. <a href="#/video">Về thư viện</a></div>'; return; }
        document.body.dataset.lang = v.lang;
        root.innerHTML = `
        <section class="hero" style="padding-top:.5rem"><div class="eyebrow">${esc(LANGS[v.lang].name)} · ${esc(v.level)}</div>
          <h1 style="font-size:clamp(1.5rem,3.4vw,2.3rem)">${esc(v.title)}</h1><p class="muted">${esc(v.topic)}</p></section>
        <div class="player-wrap"><div id="yt-slot" style="width:100%;height:100%"></div></div>
        <p class="small muted" id="player-status" role="status">Đang kết nối trình phát YouTube…</p>
        <div class="card"><h2>Điều khiển luyện nghe</h2>
          <div class="chiprow" role="group" aria-label="Tốc độ">
            ${[0.5, 0.75, 1, 1.25, 1.5].map(r => `<button class="chip" type="button" data-rate="${r}" aria-pressed="${r === 1}">${r}×</button>`).join('')}
          </div>
          <div class="chiprow">
            <button class="chip" type="button" id="set-a">Đặt điểm A (hiện tại)</button>
            <button class="chip" type="button" id="set-b">Đặt điểm B (hiện tại)</button>
            <button class="chip" type="button" id="loop-toggle" aria-pressed="false">Lặp A–B: tắt</button>
            <span class="muted small" id="ab-label">A — · B —</span>
          </div>
          <p class="small muted">Mẹo thụ đắc: xem lần 1 không dừng; lần 2 lặp A–B đoạn khó và shadowing; chỉ tra từ gây tắc.</p>
        </div>
        <div class="grid2">
          <section class="card"><h2>Mốc chương (bấm để tua)</h2>
            ${v.cues?.length ? v.cues.map(c => `<button class="cue" type="button" data-seek="${c.t}"><time>${fmtTime(c.t)}</time><span>${esc(c.text)}</span></button>`).join('')
              : '<p class="muted">Video này chưa có mốc chương/phụ đề đã kiểm chứng. Dùng phụ đề gốc (CC) trong trình phát; không hiển thị transcript giả.</p>'}
            <p class="small muted">Mốc chương lấy từ mô tả công khai của video, không phải transcript đã kiểm chứng.</p></section>
          <section class="card"><h2>Câu luyện kèm bài</h2>
            <p class="small muted">Bấm từ để tra, bấm ▶ để nghe mẫu TTS. Đây là câu của bài học Daniel, không phải phụ đề gốc của video.</p>
            ${(v.companion || []).map(s => `<p class="${v.lang === 'zh' ? 'zh' : ''}">${clickable(s, v.lang)}
              <button class="btn small ghost" type="button" data-speak="${esc(s)}" data-speak-lang="${v.lang}">▶</button></p>`).join('')}
            <button class="btn small" type="button" id="mark-watched">Đánh dấu đã xem (+10 phút nghe)</button></section>
        </div>
        <p><a href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener">Mở trên YouTube (nếu nhúng bị chặn)</a></p>`;
        const status = root.querySelector('#player-status');
        let player = null, A = null, B = null, looping = false, timer = null;
        const fallback = why => {
          const slot = root.querySelector('#yt-slot');
          const frame = document.createElement('iframe');
          frame.title = v.title; frame.id = 'yt-slot';
          frame.src = `https://www.youtube-nocookie.com/embed/${v.id}?rel=0`;
          frame.allow = 'accelerometer; autoplay; encrypted-media; picture-in-picture';
          frame.allowFullscreen = true; frame.referrerPolicy = 'strict-origin-when-cross-origin';
          slot.replaceWith(frame); player = null;
          status.textContent = `Trình phát cơ bản (youtube-nocookie). ${why} — điều khiển A–B/tốc độ cần YouTube IFrame API.`;
        };
        try {
          const YT = await loadYtApi();
          player = new YT.Player('yt-slot', {
            host: 'https://www.youtube-nocookie.com', videoId: v.id,
            playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
            events: {
              onReady: () => { status.textContent = 'Sẵn sàng. Bấm phát trong trình phát; phụ đề gốc bật bằng nút CC nếu video có.'; },
              onError: e => fallback(`YouTube báo lỗi phát/nhúng (mã ${e.data}).`),
            },
          });
        } catch { fallback('Không tải được YouTube IFrame API (mạng/chặn script).'); }
        const needPlayer = () => { if (!player?.getCurrentTime) { toast('Trình phát API chưa sẵn sàng — A–B/tốc độ chưa dùng được.'); return false; } return true; };
        root.querySelectorAll('[data-rate]').forEach(b => b.onclick = () => {
          if (!needPlayer()) return;
          player.setPlaybackRate(Number(b.dataset.rate));
          root.querySelectorAll('[data-rate]').forEach(x => x.setAttribute('aria-pressed', x === b));
        });
        root.querySelectorAll('[data-seek]').forEach(b => b.onclick = () => { if (needPlayer()) { player.seekTo(Number(b.dataset.seek), true); player.playVideo(); } });
        const abLabel = () => root.querySelector('#ab-label').textContent =
          `A ${A === null ? '—' : fmtTime(A)} · B ${B === null ? '—' : fmtTime(B)}`;
        root.querySelector('#set-a').onclick = () => { if (needPlayer()) { A = player.getCurrentTime(); abLabel(); } };
        root.querySelector('#set-b').onclick = () => { if (needPlayer()) { B = player.getCurrentTime(); abLabel(); } };
        root.querySelector('#loop-toggle').onclick = e => {
          if (A === null || B === null || B <= A) { toast('Đặt A trước B (B phải sau A) rồi mới bật lặp.'); return; }
          looping = !looping;
          e.currentTarget.textContent = `Lặp A–B: ${looping ? 'bật' : 'tắt'}`;
          e.currentTarget.setAttribute('aria-pressed', looping);
          clearInterval(timer);
          if (looping) { player.seekTo(A, true); player.playVideo();
            timer = setInterval(() => { if (player?.getCurrentTime && player.getCurrentTime() >= B) player.seekTo(A, true); }, 300); }
        };
        root.querySelector('#mark-watched').onclick = () => { addMinutes(v.lang, 10, 'listening'); toast('Đã ghi 10 phút nghe.'); };
        ctx.onLeave?.(() => clearInterval(timer));
      });
    } };
}
