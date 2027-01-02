// Data centre + account + admin views (phase 2). Real local/server actions
// only; external integrations without a real connection say so plainly.
import { S, esc, save, logAction, toast, uid, snapshotOf, mergeStates, replaceState, ankiTsv, parseImportText, searchState, difficultyStats, weeklyReport, rescueLesson, srsDue } from '../store.js';
import { LANGS, buildDictionary, lookup } from '../lessons.js';
import { api, currentUser, passkeySupported } from '../api.js';
import { syncNow, syncStatus } from '../sync.js';

const download = (name, text, type = 'application/json') => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
const BACKUP_KEY = 'daniel-polyglot-backups';
const readBackups = () => { try { return JSON.parse(localStorage.getItem(BACKUP_KEY)) || []; } catch { return []; } };
function saveLocalBackup(label) {
  const backups = [{ id: uid(), label, at: new Date().toISOString(), snapshot: snapshotOf() }, ...readBackups()].slice(0, 5);
  try { localStorage.setItem(BACKUP_KEY, JSON.stringify(backups)); return true; }
  catch { return false; }
}
const langOptions = selected => Object.values(LANGS).map(l =>
  `<option value="${l.code}" ${l.code === selected ? 'selected' : ''}>${esc(l.name)}</option>`).join('');
const fmtDate = iso => iso ? String(iso).slice(0, 16).replace('T', ' ') : '—';

export function dataView() {
  const st = S();
  const sync = syncStatus();
  const stats = difficultyStats(st);
  const items = st.customItems.map(it => `<tr><td class="${it.lang === 'zh' ? 'zh' : ''}">${esc(it.term)}</td><td>${esc(it.reading)}</td>
    <td>${esc(it.vi)}</td><td>${esc(LANGS[it.lang]?.name || it.lang)}</td>
    <td><button class="btn small ghost" type="button" data-del="${it.id}">Xóa</button></td></tr>`).join('');
  const trash = st.trash.map(it => `<tr><td>${esc(it.term)}</td><td class="small muted">${esc((it.deletedAt || '').slice(0, 10))} · tự xóa vĩnh viễn sau 30 ngày</td>
    <td><button class="btn small ghost" type="button" data-restore="${it.id}">Khôi phục</button>
    <button class="btn small ghost" type="button" data-purge="${it.id}">Xóa vĩnh viễn</button></td></tr>`).join('');
  const notes = st.notes.map(n => `<tr><td>${esc(n.title || 'Ghi chú')}</td><td class="small">${esc((n.body || '').slice(0, 120))}</td>
    <td><button class="btn small ghost" type="button" data-note-del="${n.id}">Xóa</button></td></tr>`).join('');
  const events = [...st.planner.events].sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map(e => `<tr><td>${esc(e.date)} ${esc(e.time || '')}</td><td>${esc(e.title)}</td><td>${esc(LANGS[e.lang]?.name || e.lang || '')}</td>
    <td><button class="btn small ghost" type="button" data-event-del="${e.id}">Xóa</button></td></tr>`).join('');
  const jobs = st.library.jobs.map(j => `<tr><td>${esc(j.title)}</td><td>${esc(j.company)}</td><td>${esc(j.status)}</td>
    <td><button class="btn small ghost" type="button" data-job-del="${j.id}">Xóa</button></td></tr>`).join('');
  const inbox = st.library.inbox.map(d => `<tr><td>${esc(d.title)}</td><td class="small">${esc((d.body || d.url || '').slice(0, 100))}</td>
    <td><button class="btn small ghost" type="button" data-inbox-del="${d.id}">Xóa</button></td></tr>`).join('');
  const mnemonics = st.library.mnemonics.map(m => `<tr><td>${esc(m.term)}</td><td>${esc(m.trick)}</td>
    <td><button class="btn small ghost" type="button" data-mn-del="${m.id}">Xóa</button></td></tr>`).join('');
  const backups = readBackups().map(b => `<tr><td>${esc(b.label)}</td><td class="small muted">${fmtDate(b.at)}</td>
    <td><button class="btn small ghost" type="button" data-backup-restore="${b.id}">Khôi phục (gộp)</button>
    <button class="btn small ghost" type="button" data-backup-download="${b.id}">Tải xuống</button></td></tr>`).join('');
  const integrations = [
    ['calendar', 'Lịch (Calendar)', 'Xuất file .ics thật ở mục Lịch học để nhập vào Google/Apple Calendar. Đồng bộ hai chiều chưa kết nối.'],
    ['drive', 'Google Drive', 'Chưa kết nối OAuth Drive. Sao lưu JSON tải xuống máy là đường thật hiện tại.'],
    ['notion', 'Notion', 'Chưa kết nối Notion API. Ghi chú xuất qua JSON/Markdown trong bản sao lưu.'],
    ['email', 'Email', 'Magic link/xác minh/quên mật khẩu chạy khi server cấu hình webhook email; trạng thái thật ở trang Tài khoản.'],
    ['api', 'API cá nhân', 'Chưa cấp API token công khai. API nội bộ /api/core/daniel/* yêu cầu phiên đăng nhập.'],
    ['songngu', 'Elio Song Ngữ (extension)', 'Chưa nối trực tiếp từ trang này; extension dùng chung tài khoản Elio Einfach. Trạng thái ghi tay bên dưới.'],
    ['widget', 'Widget / đồng hồ / TV', 'Chưa có widget hệ điều hành. PWA cài được từ trình duyệt; workbook in ở mục dưới.'],
  ].map(([key, name, note]) => {
    const saved = st.library.integrations[key];
    return `<tr><td><strong>${esc(name)}</strong><br><span class="small muted">${esc(note)}</span></td>
      <td>${saved ? esc(saved.status) + ' · ' + fmtDate(saved.updatedAt) : 'chưa kết nối'}</td>
      <td><button class="btn small ghost" type="button" data-integration="${key}">Đánh dấu đã xử lý tay</button></td></tr>`;
  }).join('');

  return { html: `<section class="hero"><div class="eyebrow">Trung tâm dữ liệu</div><h1>Dữ liệu của anh</h1>
    <p>Local-first + đồng bộ tài khoản CAS (hồ sơ/cài đặt/tiến độ/SRS/lỗi/video/trung tâm dữ liệu/lịch/thư viện).
    Hàng đợi offline: <strong>${sync.queued.length}</strong> bản ghi · đồng bộ cuối: ${fmtDate(sync.lastSyncAt)}
    ${sync.lastError ? `· <span class="bad">lỗi cuối: ${esc(sync.lastError)}</span>` : ''}
    ${currentUser ? '' : '· Chưa đăng nhập: dữ liệu khách sẽ gộp vào tài khoản khi đăng nhập.'}</p>
    <p><button class="btn" type="button" id="sync-now">Đồng bộ ngay</button>
    <a class="btn ghost" href="#/auth">Tài khoản &amp; bảo mật</a></p>
    <div id="sync-result" role="status"></div>
    ${sync.conflicts.length ? `<p class="small muted">Xung đột CAS gần đây: ${sync.conflicts.slice(0, 3).map(c => esc(c.key) + ' (' + fmtDate(c.at) + ', gộp rồi ghi lại)').join(' · ')}</p>` : ''}
    </section>

  <section class="card"><h2>Tìm kiếm toàn app &amp; ghi chú</h2>
    <label>Từ khóa (từ tự thêm, SRS, ghi chú, sổ lỗi, lịch, hộp thư, việc làm, mẹo nhớ, nhật ký)
      <input id="global-search" type="search" placeholder="vd: Schicht, 上班, phỏng vấn"></label>
    <div id="search-results" role="status"></div>
    <form id="note-form"><div class="grid2">
      <label>Tiêu đề ghi chú<input name="title" required></label>
      <label>Nội dung<input name="body"></label></div>
      <button class="btn ghost" type="submit">Thêm ghi chú</button></form>
    ${notes ? `<div style="overflow-x:auto"><table><tbody>${notes}</tbody></table></div>` : '<p class="muted">Chưa có ghi chú.</p>'}
  </section>

  <section class="card"><h2>Thêm một mục (Winner tự điền từ từ điển bài học → anh duyệt)</h2>
    <form id="add-form"><div class="grid2">
      <label>Từ/cụm<input name="term" required placeholder="vd: die Schicht / 上班 / shift"></label>
      <label>Ngôn ngữ<select name="lang">${langOptions(st.lang)}</select></label>
      <label>Phát âm (IPA/pinyin)<input name="reading"></label>
      <label>Nghĩa tiếng Việt<input name="vi"></label>
      <label>Ví dụ<input name="example"></label>
    </div>
    <button class="btn ghost" type="button" id="autofill">Tự điền từ từ điển bài học</button>
    <button class="btn" type="submit">Xem trước &amp; duyệt</button>
    <div id="add-preview" role="status"></div></form></section>

  <section class="card"><h2>Nhập hàng loạt đa định dạng — 4 bước</h2>
    <ol class="small muted"><li>Dán dữ liệu hoặc chọn file (CSV/TSV/Anki TSV/JSON/SRT/VTT/TXT/MD/HTML; bản sao lưu Daniel sẽ khôi phục-gộp)</li>
    <li>Phân tích &amp; xem trước</li><li>Kiểm tra trùng/lỗi (diff)</li><li>Xác nhận nhập — có hoàn tác</li></ol>
    <p class="small muted">PDF/DOCX/XLSX/âm thanh/ảnh chưa bóc tách trong trình duyệt để giữ Worker mỏng — hệ thống sẽ báo rõ thay vì nhập hỏng.</p>
    <label>Ngôn ngữ mặc định<select id="bulk-lang">${langOptions(st.lang)}</select></label>
    <label>Dữ liệu<textarea id="bulk-text" placeholder="die Pause,,giờ nghỉ,Wir machen eine Pause.,de"></textarea></label>
    <label>Hoặc chọn file<input type="file" id="bulk-file" accept=".csv,.json,.tsv,.txt,.md,.srt,.vtt,.html,.htm,.pdf,.docx,.xlsx,.apkg"></label>
    <button class="btn" type="button" id="bulk-analyze">Bước 2–3: Phân tích &amp; kiểm tra trùng/lỗi</button>
    <div id="bulk-preview" role="status"></div></section>

  <section class="card"><h2>Mục tự thêm (${st.customItems.length}) · SRS ${Object.keys(st.srs).length} thẻ · đến hạn ${srsDue().length}</h2>
    ${items ? `<div style="overflow-x:auto"><table><thead><tr><th>Từ</th><th>Phát âm</th><th>Nghĩa</th><th>Tiếng</th><th></th></tr></thead><tbody>${items}</tbody></table></div>` : '<p class="muted">Chưa có mục tự thêm.</p>'}
    <p><button class="btn ghost" type="button" id="export-anki">Xuất Anki (TSV)</button>
    <button class="btn ghost" type="button" id="export-json">Xuất sao lưu JSON đầy đủ</button>
    <button class="btn ghost" type="button" id="make-backup">Tạo bản sao lưu phiên bản (giữ 5 bản trên máy)</button></p>
    ${backups ? `<div style="overflow-x:auto"><table><tbody>${backups}</tbody></table></div>` : '<p class="small muted">Chưa có bản sao lưu phiên bản trên máy này.</p>'}
  </section>

  <section class="card"><h2>Thùng rác (${st.trash.length})</h2>
    ${trash ? `<div style="overflow-x:auto"><table><tbody>${trash}</tbody></table></div>
    <p><button class="btn ghost" type="button" id="empty-trash">Dọn sạch thùng rác (xóa vĩnh viễn)</button></p>`
    : '<p class="muted">Thùng rác trống. Xóa mặc định vào đây 30 ngày, xóa vĩnh viễn là bước riêng.</p>'}</section>

  <section class="card"><h2>Lịch học · Pomodoro · Bài cứu hộ · Báo cáo tuần</h2>
    <form id="event-form"><div class="grid2">
      <label>Tiêu đề<input name="title" required placeholder="vd: Ôn telc B1 Teil 2"></label>
      <label>Ngày<input name="date" type="date" required></label>
      <label>Giờ<input name="time" type="time"></label>
      <label>Ngôn ngữ<select name="lang">${langOptions(st.lang)}</select></label></div>
      <button class="btn ghost" type="submit">Thêm lịch</button>
      <button class="btn ghost" type="button" id="export-ics">Xuất .ics cho Calendar</button></form>
    ${events ? `<div style="overflow-x:auto"><table><tbody>${events}</tbody></table></div>` : '<p class="muted">Chưa có lịch học.</p>'}
    <div class="grid2">
      <label>Pomodoro tập trung (phút)<input id="pomo-focus" type="number" min="5" max="120" value="${st.planner.pomodoro.focusMin}"></label>
      <label>Nghỉ (phút)<input id="pomo-break" type="number" min="1" max="60" value="${st.planner.pomodoro.breakMin}"></label>
    </div>
    <p><button class="btn" type="button" id="pomo-start">Bắt đầu Pomodoro</button>
    <button class="btn ghost" type="button" id="pomo-stop">Dừng</button>
    <strong id="pomo-clock" role="status">Chưa chạy · đã hoàn thành ${st.planner.pomodoro.sessions.length} phiên</strong></p>
    <p><button class="btn ghost" type="button" id="rescue-btn">Tạo bài cứu hộ 10 phút (từ SRS đến hạn + lỗi lặp)</button>
    <button class="btn ghost" type="button" id="weekly-btn">Tạo báo cáo tuần</button></p>
    <div id="planner-result" role="status"></div>
    ${st.planner.weeklyReports.length ? `<p class="small muted">Báo cáo tuần gần nhất: ${fmtDate(st.planner.weeklyReports[0].at)} · lỗi 7 ngày ${st.planner.weeklyReports[0].errors7d} · SRS đến hạn ${st.planner.weeklyReports[0].dueSrs}</p>` : ''}
  </section>

  <section class="card"><h2>Thư viện mở rộng: hộp thư/giấy tờ · việc làm · du lịch offline · mẹo nhớ · chiến dịch</h2>
    <form id="inbox-form"><div class="grid2">
      <label>Giấy tờ/tài liệu (tiêu đề)<input name="title" required placeholder="vd: Email Hotel Adler, hợp đồng, lịch phỏng vấn"></label>
      <label>Nội dung hoặc link<input name="body"></label></div>
      <button class="btn ghost" type="submit">Lưu vào hộp thư</button></form>
    ${inbox ? `<div style="overflow-x:auto"><table><tbody>${inbox}</tbody></table></div>` : ''}
    <form id="job-form"><div class="grid2">
      <label>Vị trí<input name="title" required></label><label>Công ty<input name="company"></label>
      <label>Trạng thái<select name="status"><option>Đang tìm hiểu</option><option>Đã nộp</option><option>Phỏng vấn</option><option>Chờ kết quả</option><option>Đã nhận</option><option>Đã từ chối</option></select></label>
      <label>Ghi chú<input name="note"></label></div>
      <button class="btn ghost" type="submit">Thêm việc làm</button></form>
    ${jobs ? `<div style="overflow-x:auto"><table><tbody>${jobs}</tbody></table></div>` : ''}
    <form id="mnemonic-form"><div class="grid2">
      <label>Từ/cụm khó<input name="term" required></label><label>Mẹo nhớ<input name="trick" required></label></div>
      <button class="btn ghost" type="submit">Thêm mẹo nhớ</button></form>
    ${mnemonics ? `<div style="overflow-x:auto"><table><tbody>${mnemonics}</tbody></table></div>` : ''}
    <p><button class="btn ghost" type="button" id="travel-pack">Tạo gói du lịch offline (JSON: từ tự thêm + ghi chú + lịch)</button>
    <button class="btn ghost" type="button" id="workbook">Workbook in/PDF (mở bản in)</button></p>
    <p class="small muted">Chiến dịch/thử thách: EXP hiện tại EN ${st.progress.en.exp} · ZH ${st.progress.zh.exp} · DE ${st.progress.de.exp};
    ngày học tích lũy EN ${st.progress.en.days.length} · ZH ${st.progress.zh.days.length} · DE ${st.progress.de.days.length}.
    Bảng xếp hạng cộng đồng chưa kết nối máy chủ riêng.</p>
    <div id="library-result" role="status"></div>
  </section>

  <section class="card"><h2>Cá nhân hóa &amp; trợ năng</h2>
    <form id="prefs-form"><div class="grid2">
      <label>Giao diện<select name="theme"><option value="dark" ${st.theme === 'dark' ? 'selected' : ''}>Tối</option><option value="light" ${st.theme === 'light' ? 'selected' : ''}>Sáng</option></select></label>
      <label>Cỡ chữ (0.9–1.3)<input name="fontScale" type="number" step="0.1" min="0.9" max="1.3" value="${st.fontScale}"></label>
      <label>Cỡ phụ đề (0.8–1.5)<input name="subtitleScale" type="number" step="0.1" min="0.8" max="1.5" value="${st.subtitleScale}"></label>
      <label>Giờ nhắc ôn<input name="reminderTime" type="time" value="${esc(st.reminderTime)}"></label>
      <label>Phút/ngày English<input name="minEn" type="number" min="0" max="600" value="${st.dailyMinutes.en}"></label>
      <label>Phút/ngày 中文<input name="minZh" type="number" min="0" max="600" value="${st.dailyMinutes.zh}"></label>
      <label>Phút/ngày Deutsch<input name="minDe" type="number" min="0" max="600" value="${st.dailyMinutes.de}"></label>
      <label>Mức ẩn tiếng Việt (0–3)<input name="hideViLevel" type="number" min="0" max="3" value="${st.hideViLevel}"></label>
    </div>
    <label><input type="checkbox" name="hideVi" ${st.hideVi ? 'checked' : ''}> Ẩn tiếng Việt</label>
    <label><input type="checkbox" name="hidePinyin" ${st.hidePinyin ? 'checked' : ''}> Ẩn pinyin</label>
    <label><input type="checkbox" name="reduceMotion" ${st.reduceMotion ? 'checked' : ''}> Giảm chuyển động</label>
    <label><input type="checkbox" name="highContrast" ${st.highContrast ? 'checked' : ''}> Tương phản cao</label>
    <p><button class="btn" type="submit">Lưu cài đặt (đồng bộ tài khoản)</button>
    <button class="btn ghost" type="button" id="notify-btn">Bật thông báo trình duyệt</button></p>
    <div id="prefs-result" role="status"></div></form>
  </section>

  <section class="card"><h2>Hồ sơ học &amp; cộng đồng</h2>
    <p class="small muted">Nhiều hồ sơ trên cùng tài khoản hiện là hồ sơ nhãn/mục tiêu (chưa tách tiến độ riêng từng hồ sơ — ghi rõ để không hiểu nhầm).
    Cộng đồng: chỉ lưu tùy chọn hiển thị; chưa có máy chủ cộng đồng/bảng xếp hạng.</p>
    <form id="profiles-form"><div class="grid2">
      <label>Hồ sơ đang dùng<select name="activeProfileId">${st.library.profiles.map(p =>
        `<option value="${esc(p.id)}" ${p.id === st.library.activeProfileId ? 'selected' : ''}>${esc(p.name)} (${esc(p.role)})</option>`).join('')}</select></label>
      <label>Thêm hồ sơ<input name="newProfile" placeholder="vd: Ôn thi B1"></label>
      <label>Tên hiển thị cộng đồng<input name="communityName" value="${esc(st.library.community.displayName)}"></label>
    </div>
    <label><input type="checkbox" name="shareProgress" ${st.library.community.shareProgress ? 'checked' : ''}> Cho phép chia sẻ tiến độ (khi cộng đồng mở)</label>
    <p><button class="btn ghost" type="submit">Lưu hồ sơ/cộng đồng</button></p></form>
    <div id="notices-box" role="status"><p class="small muted">Thông báo hệ thống: ${currentUser ? 'đang tải…' : 'đăng nhập để xem.'}</p></div>
  </section>

  <section class="card"><h2>Kết nối ngoài — trạng thái thật</h2>
    <div style="overflow-x:auto"><table><tbody>${integrations}</tbody></table></div>
  </section>

  <section class="card"><h2>Điểm khó của anh (sổ lỗi thật)</h2>
    <p>Tổng lỗi đã ghi: <strong>${stats.totalErrors}</strong> · theo tiếng: ${Object.entries(stats.byLang).map(([k, v]) => `${esc(k)} ${v}`).join(' · ') || 'chưa có'}
    · SRS đến hạn ${stats.dueSrs} · lần quên (lapses) ${stats.lapses}</p>
    ${stats.topRepeated.length ? `<ul class="small">${stats.topRepeated.map(r => `<li>${esc(r.question)} — ${r.count} lần</li>`).join('')}</ul>` : '<p class="muted">Chưa có lỗi lặp lại.</p>'}
    <form id="bug-form"><label>Báo lỗi trong bài học/trang này<textarea name="message" required placeholder="Mô tả lỗi, bài học, thiết bị…"></textarea></label>
    <button class="btn ghost" type="submit">Gửi báo lỗi ${currentUser ? 'lên máy chủ' : '(chưa đăng nhập: lưu hàng đợi local)'}</button>
    <div id="bug-result" role="status"></div></form>
    ${st.library.bugQueue.length ? `<p class="small muted">Hàng đợi báo lỗi local: ${st.library.bugQueue.length} (gửi khi đăng nhập ở lần đồng bộ sau bằng nút trên).</p>` : ''}
  </section>

  <section class="card"><h2>Nhật ký thay đổi</h2>
    ${st.log.length ? `<ul class="small">${st.log.slice(0, 20).map(l => `<li>${fmtDate(l.at)} — ${esc(l.text)}</li>`).join('')}</ul>` : '<p class="muted">Chưa có thay đổi nào.</p>'}</section>`,
    bind(el, ctx) {
      const rerender = () => ctx.rerender();
      el.querySelector('#sync-now').onclick = async () => {
        const box = el.querySelector('#sync-result');
        if (!currentUser) { box.innerHTML = '<p class="notice">Chưa đăng nhập. <a href="#/auth">Đăng nhập</a> để đồng bộ; dữ liệu khách sẽ được gộp, không mất.</p>'; return; }
        box.textContent = 'Đang đồng bộ…';
        const result = await syncNow();
        box.innerHTML = `<p class="notice">Kéo dữ liệu: ${result.pulled ? 'có thay đổi' : 'không đổi'} · đẩy dữ liệu: ${result.pushed ? 'xong' : 'chưa xong (đã vào hàng đợi offline)'} · hàng đợi còn ${result.status.queued.length}.</p>`;
      };
      el.querySelector('#global-search').oninput = e => {
        const hits = searchState(e.target.value);
        el.querySelector('#search-results').innerHTML = e.target.value.trim().length < 2 ? ''
          : hits.length ? `<ul class="small">${hits.map(h => `<li><span class="badge">${esc(h.kind)}</span> <strong>${esc(h.title)}</strong> <span class="muted">${esc(h.detail)}</span></li>`).join('')}</ul>`
          : '<p class="muted">Không tìm thấy trong dữ liệu của anh.</p>';
      };
      el.querySelector('#note-form').onsubmit = e => {
        e.preventDefault();
        S().notes.unshift({ id: uid(), title: e.target.title.value.trim(), body: e.target.body.value.trim(), at: new Date().toISOString() });
        logAction('Thêm ghi chú'); save(); rerender();
      };
      el.querySelectorAll('[data-note-del]').forEach(b => b.onclick = () => {
        S().notes = S().notes.filter(n => n.id !== b.dataset.noteDel); save(); rerender();
      });
      const form = el.querySelector('#add-form');
      el.querySelector('#autofill').onclick = () => {
        const hit = lookup(buildDictionary(S().customItems), form.term.value.trim());
        if (!hit) { toast('Từ điển bài học chưa có từ này — anh điền tay, hoặc nhờ Winner trong ngăn kéo.'); return; }
        form.reading.value = hit.reading || ''; form.vi.value = hit.vi || '';
        form.example.value = hit.example || ''; form.lang.value = hit.lang || form.lang.value;
        toast('Đã tự điền — anh kiểm tra lại trước khi duyệt.');
      };
      form.onsubmit = e => {
        e.preventDefault();
        const item = { id: uid(), term: form.term.value.trim(), reading: form.reading.value.trim(), vi: form.vi.value.trim(), example: form.example.value.trim(), lang: form.lang.value };
        const dup = S().customItems.some(x => x.term.toLowerCase() === item.term.toLowerCase() && x.lang === item.lang);
        const pv = el.querySelector('#add-preview');
        pv.innerHTML = `<div class="notice">${dup ? '<strong class="bad">Trùng với mục đã có.</strong> ' : ''}
          Sẽ thêm: <strong>${esc(item.term)}</strong> (${esc(item.reading)}) — ${esc(item.vi)} · ${esc(LANGS[item.lang].name)}
          <br><button class="btn small" type="button" id="add-confirm" ${dup ? 'disabled' : ''}>Xác nhận thêm</button></div>`;
        pv.querySelector('#add-confirm')?.addEventListener('click', () => {
          S().customItems.unshift(item); logAction(`Thêm mục “${item.term}”`); save(); rerender();
          toast('Đã thêm mục.', () => { S().customItems = S().customItems.filter(x => x.id !== item.id); save(); rerender(); });
        });
      };
      let bulkFilename = '';
      el.querySelector('#bulk-file').onchange = async e => {
        const f = e.target.files[0];
        if (f) { bulkFilename = f.name; el.querySelector('#bulk-text').value = await f.text(); }
      };
      el.querySelector('#bulk-analyze').onclick = () => {
        const parsed = parseImportText(el.querySelector('#bulk-text').value, bulkFilename, el.querySelector('#bulk-lang').value);
        const pv = el.querySelector('#bulk-preview');
        if (parsed.format === 'daniel-backup') {
          pv.innerHTML = `<div class="notice"><strong>Bản sao lưu Daniel PolyGlot</strong> (xuất lúc ${fmtDate(parsed.backup.exportedAt)}).
            Khôi phục theo kiểu <strong>gộp</strong> (không mất tiến độ hiện tại), có tạo bản sao lưu trước khi gộp.
            <br><button class="btn small" type="button" id="restore-confirm">Xác nhận gộp bản sao lưu</button></div>`;
          pv.querySelector('#restore-confirm').onclick = () => {
            saveLocalBackup('Trước khi khôi phục-gộp');
            replaceState(mergeStates(S(), parsed.backup.state));
            logAction('Khôi phục-gộp bản sao lưu'); save(); rerender();
            toast('Đã gộp bản sao lưu. Bản trước khi gộp nằm trong sao lưu phiên bản.');
          };
          return;
        }
        const errors = [...parsed.errors];
        const existing = new Set(S().customItems.map(x => x.lang + ':' + x.term.toLowerCase()));
        const seen = new Set(), fresh = [], dups = [];
        for (const r of parsed.rows) {
          if (!r.term) { errors.push('Một dòng thiếu từ/câu.'); continue; }
          if (!r.vi && !r.kind) { errors.push(`Thiếu nghĩa: “${r.term}”`); continue; }
          if (!LANGS[r.lang]) r.lang = 'de';
          const k = r.lang + ':' + r.term.toLowerCase();
          if (existing.has(k) || seen.has(k)) dups.push(r); else { seen.add(k); fresh.push(r); }
        }
        pv.innerHTML = `<div class="notice"><strong>Định dạng: ${esc(parsed.format)}</strong> · ${fresh.length} mục mới sẽ thêm ·
          ${dups.length} trùng (bỏ qua) · ${errors.length} lỗi.
          ${errors.length ? `<ul class="small bad">${errors.slice(0, 10).map(e2 => `<li>${esc(e2)}</li>`).join('')}</ul>` : ''}
          ${fresh.length ? `<div style="overflow-x:auto"><table><thead><tr><th>Từ/câu</th><th>Nghĩa</th><th>Tiếng</th></tr></thead>
            <tbody>${fresh.slice(0, 20).map(r => `<tr><td>${esc(r.term)}</td><td>${esc(r.vi)}</td><td>${esc(r.lang)}</td></tr>`).join('')}</tbody></table></div>
            ${fresh.length > 20 ? `<p class="small muted">… và ${fresh.length - 20} mục nữa.</p>` : ''}
            <button class="btn small" type="button" id="bulk-confirm">Bước 4: Xác nhận nhập ${fresh.length} mục</button>` : ''}</div>`;
        pv.querySelector('#bulk-confirm')?.addEventListener('click', () => {
          const snapshot = JSON.stringify(S().customItems);
          const added = fresh.map(r => ({ ...r, id: uid() }));
          S().customItems = [...added, ...S().customItems];
          S().library.imports.unshift({ id: uid(), format: parsed.format, count: added.length, at: new Date().toISOString() });
          S().lastImportUndo = snapshot; logAction(`Nhập hàng loạt ${added.length} mục (${parsed.format})`); save(); rerender();
          toast(`Đã nhập ${added.length} mục.`, () => { S().customItems = JSON.parse(snapshot); logAction('Hoàn tác nhập hàng loạt'); save(); rerender(); });
        });
      };
      el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
        const it = S().customItems.find(x => x.id === b.dataset.del); if (!it) return;
        if (!confirm(`Xóa “${it.term}”? Mục sẽ vào thùng rác 30 ngày, khôi phục được.`)) return;
        S().customItems = S().customItems.filter(x => x.id !== it.id);
        S().trash.unshift({ ...it, deletedAt: new Date().toISOString() });
        logAction(`Xóa vào thùng rác “${it.term}”`); save(); rerender();
        toast('Đã chuyển vào thùng rác.', () => { S().trash = S().trash.filter(x => x.id !== it.id); S().customItems.unshift(it); save(); rerender(); });
      });
      el.querySelectorAll('[data-restore]').forEach(b => b.onclick = () => {
        const it = S().trash.find(x => x.id === b.dataset.restore); if (!it) return;
        S().trash = S().trash.filter(x => x.id !== it.id);
        const { deletedAt, ...rest } = it; S().customItems.unshift(rest);
        logAction(`Khôi phục “${it.term}”`); save(); rerender();
      });
      el.querySelectorAll('[data-purge]').forEach(b => b.onclick = () => {
        const it = S().trash.find(x => x.id === b.dataset.purge); if (!it) return;
        if (!confirm(`Xóa VĨNH VIỄN “${it.term}”? Không khôi phục được.`)) return;
        S().trash = S().trash.filter(x => x.id !== it.id);
        logAction(`Xóa vĩnh viễn “${it.term}”`); save(); rerender();
      });
      el.querySelector('#empty-trash')?.addEventListener('click', () => {
        if (!confirm(`Xóa vĩnh viễn toàn bộ ${S().trash.length} mục trong thùng rác?`)) return;
        S().trash = []; logAction('Dọn sạch thùng rác'); save(); rerender();
      });
      el.querySelector('#export-anki').onclick = () => { download('daniel-polyglot-anki.tsv', ankiTsv(), 'text/tab-separated-values'); logAction('Xuất Anki TSV'); save(); };
      el.querySelector('#export-json').onclick = () => { download('daniel-polyglot-backup.json', JSON.stringify(snapshotOf(), null, 2)); logAction('Xuất sao lưu JSON'); save(); };
      el.querySelector('#make-backup').onclick = () => {
        toast(saveLocalBackup('Sao lưu thủ công') ? 'Đã tạo bản sao lưu phiên bản trên máy.' : 'Bộ nhớ máy đầy — hãy tải sao lưu JSON xuống.');
        rerender();
      };
      el.querySelectorAll('[data-backup-restore]').forEach(b => b.onclick = () => {
        const backup = readBackups().find(x => x.id === b.dataset.backupRestore); if (!backup) return;
        saveLocalBackup('Trước khi khôi phục phiên bản');
        replaceState(mergeStates(S(), backup.snapshot.state));
        logAction('Khôi phục-gộp sao lưu phiên bản'); save(); rerender();
      });
      el.querySelectorAll('[data-backup-download]').forEach(b => b.onclick = () => {
        const backup = readBackups().find(x => x.id === b.dataset.backupDownload);
        if (backup) download('daniel-polyglot-backup-' + backup.id + '.json', JSON.stringify(backup.snapshot, null, 2));
      });
      el.querySelector('#event-form').onsubmit = e => {
        e.preventDefault();
        S().planner.events.unshift({ id: uid(), title: e.target.title.value.trim(), date: e.target.date.value, time: e.target.time.value, lang: e.target.lang.value });
        logAction('Thêm lịch học'); save(); rerender();
      };
      el.querySelectorAll('[data-event-del]').forEach(b => b.onclick = () => {
        S().planner.events = S().planner.events.filter(x => x.id !== b.dataset.eventDel); save(); rerender();
      });
      el.querySelector('#export-ics').onclick = () => {
        const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Daniel PolyGlot//VI'];
        for (const e of S().planner.events) {
          const dt = (e.date + 'T' + (e.time || '09:00')).replace(/[-:]/g, '') + '00';
          lines.push('BEGIN:VEVENT', 'UID:' + e.id + '@daniel-polyglot', 'DTSTART:' + dt, 'SUMMARY:' + e.title.replace(/\n/g, ' '), 'END:VEVENT');
        }
        lines.push('END:VCALENDAR');
        download('daniel-polyglot-lich-hoc.ics', lines.join('\r\n'), 'text/calendar');
      };
      let pomoTimer = null;
      el.querySelector('#pomo-start').onclick = () => {
        const focus = Math.max(5, Number(el.querySelector('#pomo-focus').value) || 25);
        S().planner.pomodoro.focusMin = focus;
        S().planner.pomodoro.breakMin = Math.max(1, Number(el.querySelector('#pomo-break').value) || 5);
        save();
        let remain = focus * 60;
        const clock = el.querySelector('#pomo-clock');
        clearInterval(pomoTimer);
        clock.textContent = `Đang tập trung ${focus} phút…`;
        pomoTimer = setInterval(() => {
          remain--;
          clock.textContent = `Còn ${Math.floor(remain / 60)}:${String(remain % 60).padStart(2, '0')} tập trung`;
          if (remain <= 0) {
            clearInterval(pomoTimer);
            S().planner.pomodoro.sessions.unshift({ id: uid(), minutes: focus, at: new Date().toISOString() });
            logAction(`Hoàn thành Pomodoro ${focus} phút`); save();
            clock.textContent = `Xong phiên ${focus} phút. Nghỉ ${S().planner.pomodoro.breakMin} phút nhé anh.`;
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification('Daniel PolyGlot', { body: 'Hết phiên Pomodoro.' });
          }
        }, 1000);
        ctx.onLeave?.(() => clearInterval(pomoTimer));
      };
      el.querySelector('#pomo-stop').onclick = () => { clearInterval(pomoTimer); el.querySelector('#pomo-clock').textContent = 'Đã dừng Pomodoro (chưa ghi phiên).'; };
      el.querySelector('#rescue-btn').onclick = () => {
        const rescue = rescueLesson();
        S().planner.rescue.unshift(rescue); save();
        el.querySelector('#planner-result').innerHTML = `<div class="notice"><strong>${esc(rescue.title)}</strong><ol>${rescue.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>`;
      };
      el.querySelector('#weekly-btn').onclick = () => {
        const report = weeklyReport();
        S().planner.weeklyReports = [report, ...S().planner.weeklyReports.filter(r => r.id !== report.id)].slice(0, 104);
        logAction('Tạo báo cáo tuần'); save();
        el.querySelector('#planner-result').innerHTML = `<div class="notice"><strong>Báo cáo tuần ${fmtDate(report.at)}</strong><ul class="small">
          ${Object.entries(report.perLang).map(([lang, p]) => `<li>${esc(LANGS[lang].name)}: ${p.minutesTotal} phút tổng · ${p.activeDays7d} ngày hoạt động/7 · ${p.lessonsDone} bài xong · EXP ${p.exp}</li>`).join('')}
          <li>Lỗi 7 ngày: ${report.errors7d} · Pomodoro 7 ngày: ${report.pomodoroSessions7d} · SRS đến hạn: ${report.dueSrs}</li></ul></div>`;
      };
      const simpleAdd = (formId, apply) => {
        el.querySelector(formId).onsubmit = e => { e.preventDefault(); apply(e.target); save(); rerender(); };
      };
      simpleAdd('#inbox-form', f => S().library.inbox.unshift({ id: uid(), title: f.title.value.trim(), body: f.body.value.trim(), at: new Date().toISOString() }));
      simpleAdd('#job-form', f => S().library.jobs.unshift({ id: uid(), title: f.title.value.trim(), company: f.company.value.trim(), status: f.status.value, note: f.note.value.trim(), at: new Date().toISOString() }));
      simpleAdd('#mnemonic-form', f => S().library.mnemonics.unshift({ id: uid(), term: f.term.value.trim(), trick: f.trick.value.trim(), at: new Date().toISOString() }));
      const simpleDelete = (attr, field) => el.querySelectorAll(`[data-${attr}]`).forEach(b => b.onclick = () => {
        S().library[field] = S().library[field].filter(x => x.id !== b.dataset[attr.replace(/-([a-z])/g, (_, c) => c.toUpperCase())]);
        save(); rerender();
      });
      simpleDelete('inbox-del', 'inbox'); simpleDelete('job-del', 'jobs'); simpleDelete('mn-del', 'mnemonics');
      el.querySelector('#travel-pack').onclick = () => {
        const pack = { app: 'Daniel PolyGlot', kind: 'travel-offline', exportedAt: new Date().toISOString(), customItems: S().customItems, notes: S().notes, events: S().planner.events, mnemonics: S().library.mnemonics };
        S().library.travelPacks.unshift({ id: uid(), at: pack.exportedAt, items: pack.customItems.length });
        save();
        download('daniel-polyglot-du-lich-offline.json', JSON.stringify(pack, null, 2));
        el.querySelector('#library-result').innerHTML = '<p class="notice">Đã tạo gói du lịch offline (file JSON dùng không cần mạng; nhập lại qua mục Nhập hàng loạt).</p>';
      };
      el.querySelector('#workbook').onclick = () => {
        const rows = S().customItems.map(it => `<tr><td>${esc(it.term)}</td><td>${esc(it.reading)}</td><td>${esc(it.vi)}</td><td>${esc(it.example)}</td></tr>`).join('');
        const win = window.open('', '_blank');
        if (!win) { toast('Trình duyệt chặn cửa sổ in — hãy cho phép popup.'); return; }
        win.document.write(`<!doctype html><title>Daniel PolyGlot Workbook</title><h1>Daniel PolyGlot — Workbook</h1>
          <p>Mục tự thêm ${S().customItems.length} · SRS ${Object.keys(S().srs).length} thẻ · in ngày ${new Date().toLocaleDateString('vi-VN')}</p>
          <table border="1" cellspacing="0" cellpadding="6"><thead><tr><th>Từ</th><th>Phát âm</th><th>Nghĩa</th><th>Ví dụ</th></tr></thead><tbody>${rows}</tbody></table>
          <script>window.print()<\/script>`);
        win.document.close();
      };
      el.querySelector('#prefs-form').onsubmit = e => {
        e.preventDefault();
        const f = e.target;
        Object.assign(S(), {
          theme: f.theme.value, fontScale: Math.min(1.3, Math.max(0.9, Number(f.fontScale.value) || 1)),
          subtitleScale: Math.min(1.5, Math.max(0.8, Number(f.subtitleScale.value) || 1)),
          reminderTime: f.reminderTime.value, hideViLevel: Math.min(3, Math.max(0, Number(f.hideViLevel.value) || 0)),
          hideVi: f.hideVi.checked, hidePinyin: f.hidePinyin.checked,
          reduceMotion: f.reduceMotion.checked, highContrast: f.highContrast.checked,
          dailyMinutes: { en: Number(f.minEn.value) || 0, zh: Number(f.minZh.value) || 0, de: Number(f.minDe.value) || 0 },
        });
        document.documentElement.dataset.theme = S().theme;
        document.documentElement.style.setProperty('--font-scale', S().fontScale);
        logAction('Cập nhật cài đặt cá nhân hóa'); save();
        el.querySelector('#prefs-result').innerHTML = '<p class="notice">Đã lưu cài đặt; sẽ đồng bộ vào tài khoản.</p>';
      };
      el.querySelector('#notify-btn').onclick = async () => {
        const box = el.querySelector('#prefs-result');
        if (typeof Notification === 'undefined') { box.innerHTML = '<p class="notice">Trình duyệt này không hỗ trợ thông báo.</p>'; return; }
        const permission = await Notification.requestPermission();
        box.innerHTML = `<p class="notice">Quyền thông báo: ${esc(permission)}. Nhắc ôn chạy khi app đang mở/Pomodoro xong; nhắc nền khi đóng app cần push server (chưa kết nối).</p>`;
      };
      el.querySelector('#profiles-form').onsubmit = e => {
        e.preventDefault();
        const f = e.target;
        if (f.newProfile.value.trim()) S().library.profiles.push({ id: uid(), name: f.newProfile.value.trim(), role: 'learner' });
        S().library.activeProfileId = f.activeProfileId.value;
        S().library.community.displayName = f.communityName.value.trim();
        S().library.community.shareProgress = f.shareProgress.checked;
        save(); rerender();
      };
      el.querySelectorAll('[data-integration]').forEach(b => b.onclick = () => {
        S().library.integrations[b.dataset.integration] = { status: 'đã xử lý tay (chưa đồng bộ tự động)', updatedAt: new Date().toISOString() };
        save(); rerender();
      });
      el.querySelector('#bug-form').onsubmit = async e => {
        e.preventDefault();
        const message = e.target.message.value.trim();
        const box = el.querySelector('#bug-result');
        if (!currentUser) {
          S().library.bugQueue.unshift({ id: uid(), message, context: location.hash, at: new Date().toISOString() });
          save();
          box.innerHTML = '<p class="notice">Đã lưu vào hàng đợi local. Đăng nhập rồi gửi lại để tới máy chủ.</p>';
          return;
        }
        try {
          const queued = [...S().library.bugQueue];
          for (const item of queued) await api.reportBug({ message: item.message, context: item.context, lang: S().lang });
          S().library.bugQueue = [];
          const result = await api.reportBug({ message, context: location.hash, lang: S().lang });
          save();
          box.innerHTML = `<p class="notice">Đã gửi báo lỗi lên máy chủ (mã ${esc(result.id)}${queued.length ? `, kèm ${queued.length} báo lỗi chờ trước đó` : ''}).</p>`;
          e.target.reset();
        } catch (err) { box.innerHTML = `<p class="notice bad">Chưa gửi được: ${esc(err.message)}</p>`; }
      };
      if (currentUser) {
        api.notices().then(data => {
          const box = el.querySelector('#notices-box');
          if (!box) return;
          box.innerHTML = data.notices?.length
            ? `<h3>Thông báo hệ thống</h3><ul class="small">${data.notices.map(n => `<li><span class="badge">${esc(n.level)}</span> <strong>${esc(n.title)}</strong> — ${esc(n.body)} <span class="muted">(${fmtDate(n.at)})</span></li>`).join('')}</ul>`
            : '<p class="small muted">Thông báo hệ thống: chưa có thông báo nào.</p>';
        }).catch(err => { const box = el.querySelector('#notices-box'); if (box) box.innerHTML = `<p class="small bad">Chưa tải được thông báo: ${esc(err.message)}</p>`; });
      }
    } };
}

export function authView() {
  const st = S();
  const params = new URLSearchParams(((typeof location !== 'undefined' ? location.hash : '').split('?')[1] || ''));
  const magicToken = params.get('magic'), resetToken = params.get('reset'), verifyToken = params.get('verify');
  const coreError = params.get('coreAuthError');
  return { html: `<section class="auth-shell"><div class="auth-icon" aria-hidden="true">✦</div><div class="eyebrow">Tài khoản Daniel PolyGlot</div><h1>Daniel PolyGlot</h1><p class="auth-sub">Đăng nhập để tiếp tục lộ trình</p>
    <p id="auth-status" role="status">Đang kiểm tra phiên đăng nhập…</p>
    ${coreError ? `<p class="notice bad">Đăng nhập Google chưa xong (mã ${esc(coreError)}). Nếu Google chưa liên kết, hãy đăng nhập bằng mật khẩu trước rồi bấm “Liên kết Google”.</p>` : ''}
    <p class="small muted">Một tài khoản hợp nhất dùng chung với Elio Einfach/Sprachmeisterschaft (chống trùng).
    Học thử khách không cần đăng nhập; khi đăng nhập, dữ liệu khách được <strong>gộp</strong> vào tài khoản.
    ${st.syncMeta.guestMergedAt ? `Đã gộp dữ liệu khách lúc ${fmtDate(st.syncMeta.guestMergedAt)}.` : ''}</p></section>

    ${magicToken ? `<section class="card"><h2>Đăng nhập bằng liên kết email</h2>
      <label>Mã 2FA (nếu tài khoản đã bật)<input id="magic-totp" inputmode="numeric" autocomplete="one-time-code"></label>
      <p><button class="btn" type="button" id="magic-consume">Đăng nhập ngay</button></p>
      <div id="magic-result" role="status"></div></section>` : ''}
    ${resetToken ? `<section class="card"><h2>Đặt lại mật khẩu</h2>
      <label>Mật khẩu mới (≥8 ký tự)<input id="reset-password" type="password" autocomplete="new-password"></label>
      <p><button class="btn" type="button" id="reset-submit">Đặt lại mật khẩu</button></p>
      <div id="reset-result" role="status"></div></section>` : ''}
    ${verifyToken ? `<section class="card"><h2>Xác minh email</h2>
      <p><button class="btn" type="button" id="verify-consume">Xác minh email này</button></p>
      <div id="verify-result" role="status"></div></section>` : ''}

    <section class="card auth-card" id="auth-card" hidden><h2>Đăng nhập</h2>
      <form id="auth-form"><div class="grid2">
      <label>Email<input name="email" type="email" required autocomplete="email"></label>
      <label>Mật khẩu<input name="password" type="password" required autocomplete="current-password"></label>
      <label>Tên hiển thị (chỉ khi đăng ký)<input name="name" autocomplete="name"></label>
      <label id="totp-field" hidden>Mã 2FA 6 số / mã khôi phục<input name="totp" inputmode="numeric" autocomplete="one-time-code"></label>
      </div>
      <p><button class="btn" type="submit" data-mode="login">Đăng nhập</button>
      <button class="btn ghost" type="submit" data-mode="register">Đăng ký mới</button>
      <button class="btn ghost" type="button" id="google-btn">Đăng nhập Google</button>
      <button class="btn ghost" type="button" id="passkey-login-btn" ${passkeySupported() ? '' : 'disabled'}>Đăng nhập passkey</button></p>
      <p class="small muted">${passkeySupported() ? 'Passkey dùng vân tay/khuôn mặt/khóa bảo mật của thiết bị; máy chủ xác minh chữ ký thật.' : 'Thiết bị/trình duyệt này không hỗ trợ passkey.'}
      Google quay về đúng <code>/daniel-polyglot/</code>.</p></form>
      <form id="email-form"><div class="grid2">
      <label>Email nhận liên kết<input name="email" type="email" required autocomplete="email"></label></div>
      <p><button class="btn ghost" type="submit" data-email-mode="magic">Gửi liên kết đăng nhập (magic link)</button>
      <button class="btn ghost" type="submit" data-email-mode="forgot">Quên mật khẩu</button></p>
      <div id="email-result" role="status"></div>
      <p class="small muted" id="email-capability">Đang kiểm tra cấu hình email phía server…</p></form>
    </section>

    <section class="card" id="onboarding-card">
      <h2>Onboarding &amp; hồ sơ học</h2>
      <form id="onboarding-form"><div class="grid2">
        <label>Tên hiển thị<input name="displayName" value="${esc(st.profile.displayName)}"></label>
        <label>Mục tiêu<input name="goal" value="${esc(st.profile.goal)}" placeholder="vd: Đi làm Đức, phỏng vấn B1"></label>
        <label>Mục tiêu English<input name="targetEn" value="${esc(st.profile.targetLevels.en)}" placeholder="B2 / IELTS 6.5"></label>
        <label>Mục tiêu 中文<input name="targetZh" value="${esc(st.profile.targetLevels.zh)}" placeholder="HSK 4"></label>
        <label>Mục tiêu Deutsch<input name="targetDe" value="${esc(st.profile.targetLevels.de)}" placeholder="telc B1/B2"></label>
        <label>Ngày thi/phỏng vấn Deutsch<input name="examDe" type="date" value="${esc(st.profile.examDates.de)}"></label>
        <label>Ngày học/tuần<input name="weeklyDays" type="number" min="1" max="7" value="${st.profile.weeklyDays}"></label>
        <label>Riêng tư<select name="privacy"><option value="private" ${st.profile.privacy === 'private' ? 'selected' : ''}>Riêng tư</option>
        <option value="shared-progress" ${st.profile.privacy === 'shared-progress' ? 'selected' : ''}>Chia sẻ tiến độ</option></select></label>
      </div>
      <p><button class="btn" type="submit">Lưu hồ sơ (đồng bộ tài khoản)</button></p>
      <div id="onboarding-result" role="status"></div></form>
    </section>

    <section class="card" id="user-card" hidden></section>`,
    bind(el, ctx) {
      const status = el.querySelector('#auth-status');
      const showError = (box, err) => { box.innerHTML = `<p class="notice bad">${esc(err.message)}</p>`; };
      el.querySelector('#magic-consume')?.addEventListener('click', async () => {
        const box = el.querySelector('#magic-result');
        try {
          const user = await api.magicConsume(magicToken, el.querySelector('#magic-totp').value.trim() || undefined);
          toast(`Xin chào ${user.name}.`);
          location.hash = '#/choose';
        } catch (err) { showError(box, err); }
      });
      el.querySelector('#reset-submit')?.addEventListener('click', async () => {
        const box = el.querySelector('#reset-result');
        try {
          const result = await api.resetPassword(resetToken, el.querySelector('#reset-password').value);
          box.innerHTML = `<p class="notice">${esc(result.message)}</p>`;
          location.hash = '#/auth';
        } catch (err) { showError(box, err); }
      });
      el.querySelector('#verify-consume')?.addEventListener('click', async () => {
        const box = el.querySelector('#verify-result');
        try { await api.verifyEmailConsume(verifyToken); box.innerHTML = '<p class="notice">Email đã được xác minh.</p>'; }
        catch (err) { showError(box, err); }
      });
      api.capabilities().then(data => {
        const box = el.querySelector('#email-capability');
        if (box) box.textContent = data.capabilities.email.configured
          ? 'Email phía server: đã cấu hình webhook gửi thư.'
          : 'Email phía server: CHƯA cấu hình webhook (DANIEL_EMAIL_WEBHOOK_URL) — magic link/quên mật khẩu sẽ báo lỗi thật, không giả lập đã gửi.';
      }).catch(() => {
        const box = el.querySelector('#email-capability');
        if (box) box.textContent = 'Chưa kết nối được máy chủ để kiểm tra cấu hình email.';
      });
      el.querySelector('#onboarding-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        S().profile = {
          ...S().profile, displayName: f.displayName.value.trim(), goal: f.goal.value.trim(),
          targetLevels: { en: f.targetEn.value.trim(), zh: f.targetZh.value.trim(), de: f.targetDe.value.trim() },
          examDates: { ...S().profile.examDates, de: f.examDe.value },
          weeklyDays: Math.min(7, Math.max(1, Number(f.weeklyDays.value) || 6)),
          privacy: f.privacy.value, onboarded: true,
        };
        save();
        const box = el.querySelector('#onboarding-result');
        if (currentUser && f.displayName.value.trim()) {
          try { await api.updateProfileName(f.displayName.value.trim()); } catch { /* local profile still saved */ }
        }
        box.innerHTML = '<p class="notice">Đã lưu hồ sơ học; sẽ đồng bộ vào tài khoản khi có mạng.</p>';
      };
      api.me().then(async user => {
        if (!user) {
          status.textContent = 'Chưa đăng nhập (học khách vẫn dùng được; Winner AI và đồng bộ cần đăng nhập).';
          el.querySelector('#auth-card').hidden = false;
          return;
        }
        status.textContent = `Đã đăng nhập: ${user.name} (${user.email}) · vai trò ${user.role}`;
        const uc = el.querySelector('#user-card');
        uc.hidden = false;
        uc.innerHTML = '<p>Đang tải trạng thái bảo mật…</p>';
        let account = null;
        try { account = await api.account(); } catch (err) { uc.innerHTML = `<p class="notice bad">Chưa tải được trạng thái bảo mật: ${esc(err.message)}</p>`; return; }
        const sec = account.security;
        uc.innerHTML = `<h2>Phiên &amp; bảo mật</h2>
          <ul class="small">
            <li>Email: ${esc(user.email)} · ${sec.emailVerified ? 'đã xác minh' : 'chưa xác minh'}
              ${sec.emailVerified ? '' : '<button class="btn small ghost" type="button" id="verify-request">Gửi thư xác minh</button>'}</li>
            <li>Google: ${account.linked.google ? 'đã liên kết' : 'chưa liên kết'}
              ${account.linked.google ? '' : '<button class="btn small ghost" type="button" id="google-link">Liên kết Google</button>'}</li>
            <li>Mật khẩu: ${account.linked.passwordUsable ? 'đang dùng được' : 'chưa có mật khẩu dùng được (tài khoản Google) — đặt ở dưới'}</li>
            <li>2FA TOTP: ${sec.totpEnabled ? `đã bật · mã khôi phục còn ${sec.recoveryCodesLeft}` : 'chưa bật'}</li>
            <li>Passkey: ${sec.passkeys.length} khóa</li>
            <li>Phiên đang hoạt động: ${account.sessions.length} (gần nhất ${fmtDate(account.sessions[0]?.createdAt ? new Date(account.sessions[0].createdAt).toISOString() : null)})</li>
            ${sec.deletion ? `<li class="bad">Đã lên lịch xóa tài khoản, thực hiện sau ${fmtDate(sec.deletion.executeAfter)}.
              <button class="btn small ghost" type="button" id="delete-cancel">Hủy xóa</button></li>` : ''}
          </ul>
          <p class="small muted">${esc(account.linked.note)}</p>
          <p><button class="btn ghost" type="button" id="logout-btn">Đăng xuất</button>
          <button class="btn ghost" type="button" id="revoke-btn">Đăng xuất các phiên khác</button>
          ${user.role === 'admin' ? '<a class="btn" href="#/admin">Mở quản trị</a>' : ''}
          <a class="btn ghost" href="#/data">Trung tâm dữ liệu</a></p>
          <div id="security-result" role="status"></div>

          <h3>Đổi/đặt mật khẩu</h3>
          <form id="password-form"><div class="grid2">
            <label>Mật khẩu hiện tại<input name="current" type="password" autocomplete="current-password"></label>
            <label>Mật khẩu mới (≥8)<input name="next" type="password" required autocomplete="new-password"></label></div>
            <button class="btn ghost" type="submit">Đổi mật khẩu</button></form>

          <h3>2FA (TOTP)</h3>
          ${sec.totpEnabled
            ? `<form id="totp-disable-form"><div class="grid2">
                <label>Mật khẩu<input name="password" type="password" autocomplete="current-password"></label>
                <label>Mã 2FA<input name="code" inputmode="numeric" required></label></div>
                <button class="btn ghost" type="submit">Tắt 2FA</button></form>`
            : `<p><button class="btn ghost" type="button" id="totp-setup">Tạo khóa 2FA</button></p>
               <div id="totp-setup-box"></div>
               <form id="totp-enable-form" hidden><label>Mã 6 số từ app xác thực<input name="code" inputmode="numeric" required></label>
               <button class="btn" type="submit">Bật 2FA</button></form>`}

          <h3>Passkey</h3>
          ${sec.passkeys.length ? `<ul class="small">${sec.passkeys.map(p => `<li>${esc(p.label)} · tạo ${fmtDate(p.createdAt)} · dùng cuối ${fmtDate(p.lastUsedAt)}
            <button class="btn small ghost" type="button" data-passkey-del="${esc(p.id)}">Xóa</button></li>`).join('')}</ul>` : '<p class="muted">Chưa có passkey.</p>'}
          <form id="passkey-form"><label>Tên passkey<input name="label" placeholder="vd: Điện thoại của anh"></label>
          <button class="btn ghost" type="submit" ${passkeySupported() ? '' : 'disabled'}>Thêm passkey thiết bị này</button>
          ${passkeySupported() ? '' : '<span class="small muted">Thiết bị không hỗ trợ WebAuthn.</span>'}</form>

          <h3>Xóa tài khoản</h3>
          <p class="small muted">Xóa có thời gian chờ 7 ngày và hủy được. Tài khoản dùng chung với Elio Einfach nên xóa vĩnh viễn do admin thực hiện sau thời gian chờ.
          Hãy xuất sao lưu JSON ở Trung tâm dữ liệu trước.</p>
          <form id="delete-form"><div class="grid2">
            <label>Mật khẩu<input name="password" type="password" autocomplete="current-password"></label>
            <label>Mã 2FA (nếu bật)<input name="totp" inputmode="numeric"></label>
            <label>Gõ DELETE để xác nhận<input name="confirm" required></label></div>
            <label><input type="checkbox" name="backupAck" required> Tôi đã sao lưu dữ liệu</label>
            <p><button class="btn ghost" type="submit">Lên lịch xóa tài khoản</button></p></form>`;
        const result = uc.querySelector('#security-result');
        const act = async (fn, success) => {
          try { const out = await fn(); result.innerHTML = `<p class="notice">${esc(success(out))}</p>`; }
          catch (err) { showError(result, err); }
        };
        uc.querySelector('#logout-btn').onclick = async () => {
          try { await api.logout(); toast('Đã đăng xuất.'); ctx.rerender(); } catch (err) { toast(err.message); }
        };
        uc.querySelector('#revoke-btn').onclick = () => act(() => api.revokeOtherSessions(), out => `Đã đăng xuất ${out.revoked} phiên khác.`);
        uc.querySelector('#verify-request')?.addEventListener('click', () => act(() => api.verifyEmailRequest(), out => out.message));
        uc.querySelector('#google-link')?.addEventListener('click', async () => {
          try { await api.googleStart({ link: true }); } catch (err) { showError(result, err); }
        });
        uc.querySelector('#delete-cancel')?.addEventListener('click', async () => {
          await act(() => api.deleteAccountCancel(), () => 'Đã hủy lịch xóa tài khoản.');
          ctx.rerender();
        });
        uc.querySelector('#password-form').onsubmit = e => {
          e.preventDefault();
          act(() => api.changePassword(e.target.current.value, e.target.next.value), out => out.message);
        };
        uc.querySelector('#totp-setup')?.addEventListener('click', async () => {
          try {
            const setup = await api.totpSetup();
            uc.querySelector('#totp-setup-box').innerHTML = `<div class="notice">Khóa bí mật (chỉ hiện lần này): <code>${esc(setup.secret)}</code><br>
              Liên kết otpauth: <code class="small">${esc(setup.otpauthUrl)}</code><br>${esc(setup.message)}</div>`;
            uc.querySelector('#totp-enable-form').hidden = false;
          } catch (err) { showError(result, err); }
        });
        uc.querySelector('#totp-enable-form')?.addEventListener('submit', async e => {
          e.preventDefault();
          try {
            const out = await api.totpEnable(e.target.code.value.trim());
            result.innerHTML = `<div class="notice">${esc(out.message)}<br><strong>Mã khôi phục:</strong> ${out.recoveryCodes.map(esc).join(' · ')}</div>`;
          } catch (err) { showError(result, err); }
        });
        uc.querySelector('#totp-disable-form')?.addEventListener('submit', async e => {
          e.preventDefault();
          await act(() => api.totpDisable(e.target.password.value, e.target.code.value.trim()), () => 'Đã tắt 2FA.');
          ctx.rerender();
        });
        uc.querySelector('#passkey-form').onsubmit = async e => {
          e.preventDefault();
          try {
            await api.passkeyRegister(e.target.label.value.trim() || 'Passkey');
            toast('Đã thêm passkey.');
            ctx.rerender();
          } catch (err) { showError(result, err); }
        };
        uc.querySelectorAll('[data-passkey-del]').forEach(b => b.onclick = async () => {
          if (!confirm('Xóa passkey này? Thiết bị đó sẽ không đăng nhập bằng passkey được nữa.')) return;
          await act(() => api.passkeyDelete(b.dataset.passkeyDel), () => 'Đã xóa passkey.');
          ctx.rerender();
        });
        uc.querySelector('#delete-form').onsubmit = async e => {
          e.preventDefault();
          const f = e.target;
          await act(() => api.deleteAccountRequest({
            password: f.password.value, totp: f.totp.value.trim() || undefined,
            confirm: f.confirm.value.trim(), backupAck: f.backupAck.checked,
          }), out => `Đã lên lịch xóa sau ${fmtDate(out.deletion.executeAfter)}. Hủy được trước hạn.`);
          ctx.rerender();
        };
      });
      let mode = 'login';
      el.querySelectorAll('#auth-form [data-mode]').forEach(b => b.onclick = () => mode = b.dataset.mode);
      el.querySelector('#auth-form')?.addEventListener('submit', async e => {
        e.preventDefault();
        const f = e.target;
        try {
          const user = mode === 'login'
            ? await api.login(f.email.value.trim(), f.password.value, f.totp.value.trim() || undefined)
            : await api.register(f.email.value.trim(), f.password.value, f.name.value.trim());
          toast(`Xin chào ${user.name}.`);
          location.hash = '#/choose';
        } catch (err) {
          if (err.code === 'TOTP_REQUIRED' || err.code === 'TOTP_INVALID') el.querySelector('#totp-field').hidden = false;
          status.innerHTML = `<span class="bad">${esc(err.message)}</span>`;
        }
      });
      el.querySelector('#google-btn')?.addEventListener('click', async () => {
        try { await api.googleStart(); } catch (err) { status.innerHTML = `<span class="bad">${esc(err.message)}</span>`; }
      });
      el.querySelector('#passkey-login-btn')?.addEventListener('click', async () => {
        try {
          const email = el.querySelector('#auth-form [name=email]')?.value.trim();
          const user = await api.passkeyLogin(email || undefined);
          toast(`Xin chào ${user.name}.`);
          location.hash = '#/choose';
        } catch (err) { status.innerHTML = `<span class="bad">${esc(err.message)}</span>`; }
      });
      let emailMode = 'magic';
      el.querySelectorAll('#email-form [data-email-mode]').forEach(b => b.onclick = () => emailMode = b.dataset.emailMode);
      el.querySelector('#email-form')?.addEventListener('submit', async e => {
        e.preventDefault();
        const box = el.querySelector('#email-result');
        try {
          const out = emailMode === 'magic'
            ? await api.magicRequest(e.target.email.value.trim())
            : await api.forgotPassword(e.target.email.value.trim());
          box.innerHTML = `<p class="notice">${esc(out.message)}</p>`;
        } catch (err) { showError(box, err); }
      });
    } };
}

export function adminView() {
  return { html: `<section class="hero"><div class="eyebrow">Quản trị Daniel PolyGlot</div><h1>Quản trị</h1>
    <p>Chỉ hiển thị số liệu thật từ gateway/manifest tĩnh. CPU/hàng đợi chưa có endpoint sẽ ghi rõ, không bịa số.
    Khóa API không bao giờ hiển thị ở trình duyệt.</p>
    <div id="admin-status" role="status">Đang kiểm tra quyền…</div></section>
    <section class="card"><h2>Hệ thống &amp; nội dung (manifest tĩnh phía client)</h2><div id="admin-system">Đang tải…</div></section>
    <section class="card"><h2>Tổng quan máy chủ (admin)</h2><div id="admin-overview">—</div></section>
    <section class="card"><h2>Hồ AI &amp; định tuyến (admin)</h2><div id="admin-ai">—</div><div id="admin-routing" class="small"></div></section>
    <section class="card"><h2>DeepL</h2><div id="admin-deepl">—</div>
      <p class="small muted">DeepL: 1.000.000 ký tự một lần tổng cộng, không phải hạn mức làm mới.</p></section>
    <section class="card"><h2>Người dùng (admin)</h2><div id="admin-users">—</div></section>
    <section class="card" id="admin-manage" hidden><h2>Cờ tính năng · Thông báo · Nguồn/bản quyền · Nghiệm thu thiết bị · Báo lỗi</h2>
      <div id="admin-flags"></div>
      <form id="notice-form"><div class="grid2">
        <label>Tiêu đề thông báo<input name="title" required></label>
        <label>Mức<select name="level"><option value="info">Thông tin</option><option value="warn">Cảnh báo</option><option value="maintenance">Bảo trì</option></select></label>
        <label>Nội dung<input name="body" required></label></div>
        <button class="btn ghost" type="submit">Đăng thông báo</button></form>
      <div id="admin-notices"></div>
      <form id="source-form"><div class="grid2">
        <label>Tên nguồn<input name="name" required placeholder="vd: HSK PDFs anh cung cấp"></label>
        <label>URL https<input name="url"></label>
        <label>Giấy phép/quyền dùng<input name="license"></label>
        <label>Phạm vi<input name="scope"></label></div>
        <button class="btn ghost" type="submit">Thêm nguồn/bản quyền</button></form>
      <div id="admin-sources"></div>
      <form id="device-form"><div class="grid2">
        <label>Thiết bị<input name="device" required placeholder="vd: Điện thoại anh, Chrome Android"></label>
        <label>Kết quả<select name="result"><option value="pass">Đạt</option><option value="partial">Một phần</option><option value="fail">Chưa đạt</option></select></label>
        <label>Ghi chú<input name="notes"></label></div>
        <button class="btn ghost" type="submit">Ghi nghiệm thu thiết bị thật</button></form>
      <div id="admin-devices"></div>
      <h3>Báo lỗi trong bài</h3><div id="admin-bugs"></div>
      <div id="admin-manage-result" role="status"></div>
    </section>`,
    bind(el, ctx) {
      const status = el.querySelector('#admin-status');
      const fail = (selector, err) => { const box = el.querySelector(selector); if (box) box.innerHTML = `<span class="bad">${esc(err.message)}</span>`; };
      // Static manifest counts (client-side, cacheable) + config capabilities.
      (async () => {
        const parts = [];
        try {
          const cfg = await api.danielConfig();
          parts.push(`<p>Daniel PolyGlot v${cfg.version} · core ${cfg.coreEnabled ? 'bật' : 'tắt'} · email ${cfg.capabilities.email.configured ? 'đã cấu hình webhook' : 'chưa cấu hình'} · Google ${cfg.capabilities.google.configured ? 'đã cấu hình' : 'chưa cấu hình'}</p>
            <p class="notice">CPU Worker: ${esc(cfg.capabilities.cpu.reason)}<br>Hàng đợi việc nặng: ${esc(cfg.capabilities.queue.reason)}</p>`);
        } catch (err) { parts.push(`<p class="bad">Chưa tải được /api/daniel-polyglot/config: ${esc(err.message)}</p>`); }
        for (const [label, path, pick] of [
          ['Video nhúng', 'data/videos/manifest.json', d => `${d.total} video (EN ${d.counts?.en} · DE ${d.counts?.de} · ZH ${d.counts?.zh})`],
          ['Từ vựng HSK', 'data/hsk/manifest.json', d => `${d.total_unique} mục duy nhất`],
          ['Giáo trình', 'data/curriculum/manifest.json', d => JSON.stringify(d.counts || d.total || d).slice(0, 200)],
        ]) {
          try {
            const res = await fetch(path);
            if (!res.ok) throw new Error('HTTP ' + res.status);
            parts.push(`<p>${esc(label)}: <strong>${esc(pick(await res.json()))}</strong> <span class="small muted">(${esc(path)})</span></p>`);
          } catch { parts.push(`<p class="small muted">${esc(label)}: chưa có manifest ${esc(path)} trên bản này.</p>`); }
        }
        el.querySelector('#admin-system').innerHTML = parts.join('');
      })();
      api.me().then(async user => {
        if (!user) {
          status.innerHTML = 'Chưa đăng nhập. <a href="#/auth">Đăng nhập</a> bằng tài khoản admin để quản trị.';
          return;
        }
        if (user.role !== 'admin') {
          status.textContent = `Tài khoản ${user.email} không phải admin — gateway sẽ từ chối các mục quản trị (403).`;
          return;
        }
        status.textContent = `Admin: ${user.name} (${user.email})`;
        el.querySelector('#admin-manage').hidden = false;
        try {
          const overview = await api.adminOverview();
          el.querySelector('#admin-overview').innerHTML = `
            <ul class="small">
              <li>Người dùng: ${overview.counts.users} · phiên hoạt động: ${overview.counts.activeSessions} · bản ghi Daniel: ${overview.counts.danielStateRecords}</li>
              <li>2FA: ${overview.counts.totpUsers} tài khoản · passkey: ${overview.counts.passkeyUsers} tài khoản</li>
              <li>Giờ máy chủ: ${fmtDate(overview.system.serverTime)} · core ${overview.system.coreEnabled ? 'bật' : 'tắt'}</li>
              <li>Phân tích điểm khó (mẫu ${overview.difficulty.sampledProgressRecords} bản ghi tiến độ, ${overview.difficulty.sampledErrors} lỗi):
                ${Object.entries(overview.difficulty.errorsByLang).map(([k, v]) => `${esc(k)} ${v}`).join(' · ') || 'chưa có lỗi'}</li>
              ${overview.difficulty.topQuestions.length ? `<li>Câu hay sai: ${overview.difficulty.topQuestions.map(q => `${esc(q.question)} (${q.count})`).join(' · ')}</li>` : ''}
              ${overview.pendingDeletions.length ? `<li class="bad">Chờ xóa tài khoản: ${overview.pendingDeletions.map(d => esc(d.userId) + ' sau ' + fmtDate(d.executeAfter)).join(' · ')}</li>` : ''}
            </ul>`;
          const flagsBox = el.querySelector('#admin-flags');
          flagsBox.innerHTML = `<h3>Cờ tính năng</h3><p>${Object.entries(overview.flags).map(([key, value]) =>
            `<label class="chip"><input type="checkbox" data-flag="${esc(key)}" ${value ? 'checked' : ''}> ${esc(key)}</label>`).join(' ')}
            <button class="btn small" type="button" id="flags-save">Lưu cờ</button></p>`;
          flagsBox.querySelector('#flags-save').onclick = async () => {
            const flags = {};
            flagsBox.querySelectorAll('[data-flag]').forEach(input => flags[input.dataset.flag] = input.checked);
            try { await api.adminFlags(flags); toast('Đã lưu cờ tính năng.'); }
            catch (err) { fail('#admin-manage-result', err); }
          };
          const listWithDelete = (selector, items, render, deleteFn) => {
            const box = el.querySelector(selector);
            box.innerHTML = items.length ? `<ul class="small">${items.map(item =>
              `<li>${render(item)} <button class="btn small ghost" type="button" data-del-id="${esc(item.id)}">Xóa</button></li>`).join('')}</ul>`
              : '<p class="small muted">Chưa có mục nào.</p>';
            box.querySelectorAll('[data-del-id]').forEach(b => b.onclick = async () => {
              try { await deleteFn(b.dataset.delId); ctx.rerender(); } catch (err) { fail('#admin-manage-result', err); }
            });
          };
          listWithDelete('#admin-notices', overview.notices,
            n => `<span class="badge">${esc(n.level)}</span> <strong>${esc(n.title)}</strong> — ${esc(n.body)} <span class="muted">${fmtDate(n.at)}</span>`,
            id => api.adminNotice({ deleteId: id }));
          listWithDelete('#admin-sources', overview.sources,
            s => `<strong>${esc(s.name)}</strong> ${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">nguồn</a>` : ''} · ${esc(s.license || '')} · ${esc(s.scope || '')}`,
            id => api.adminSource({ deleteId: id }));
          listWithDelete('#admin-devices', overview.deviceChecks,
            d => `<strong>${esc(d.device)}</strong> — ${esc(d.result)} · ${esc(d.notes || '')} <span class="muted">${fmtDate(d.at)}</span>`,
            id => api.adminDeviceCheck({ deleteId: id }));
          const bugsBox = el.querySelector('#admin-bugs');
          bugsBox.innerHTML = overview.bugReports.length ? `<ul class="small">${overview.bugReports.map(r =>
            `<li><span class="badge">${esc(r.status)}</span> ${esc(r.message)} <span class="muted">${esc(r.email)} · ${esc(r.context || '')} · ${fmtDate(r.at)}</span>
            ${r.status === 'open' ? `<button class="btn small ghost" type="button" data-bug-fix="${esc(r.id)}">Đã sửa</button>` : ''}</li>`).join('')}</ul>`
            : '<p class="small muted">Chưa có báo lỗi.</p>';
          bugsBox.querySelectorAll('[data-bug-fix]').forEach(b => b.onclick = async () => {
            try { await api.adminBugResolve(b.dataset.bugFix, 'fixed'); ctx.rerender(); }
            catch (err) { fail('#admin-manage-result', err); }
          });
        } catch (err) { fail('#admin-overview', err); }
        api.adminAiConfigs().then(d => {
          el.querySelector('#admin-ai').innerHTML = d.items?.length
            ? `<div style="overflow-x:auto"><table><thead><tr><th>Nhãn</th><th>Provider</th><th>Model</th><th>Bật</th><th>Ưu tiên</th><th>Cooldown</th><th></th></tr></thead>
               <tbody>${d.items.map(i => `<tr><td>${esc(i.label)}</td><td>${esc(i.provider)}</td><td>${esc(i.model)}</td>
               <td>${i.enabled ? '✓' : '—'}</td><td>${esc(String(i.priority))}</td>
               <td>${i.cooldown ? esc(JSON.stringify(i.cooldown).slice(0, 80)) : '—'}</td>
               <td><button class="btn small ghost" type="button" data-ai-test="${esc(i.id)}">Kiểm tra</button></td></tr>`).join('')}</tbody></table></div>
               <div id="ai-test-result" role="status"></div>`
            : 'Hồ AI trống.';
          el.querySelectorAll('[data-ai-test]').forEach(b => b.onclick = async () => {
            const box = el.querySelector('#ai-test-result');
            box.textContent = 'Đang kiểm tra AI thật qua gateway…';
            try {
              const result = await api.adminAiTest(b.dataset.aiTest);
              box.innerHTML = `<p class="notice">Kết quả kiểm tra: ${esc(JSON.stringify(result).slice(0, 400))}</p>`;
            } catch (err) { box.innerHTML = `<p class="notice bad">${esc(err.message)}</p>`; }
          });
        }).catch(err => fail('#admin-ai', err));
        api.adminRouting().then(d => {
          el.querySelector('#admin-routing').innerHTML =
            `<p>Định tuyến AI: ${Object.keys(d.rules || {}).length} quy tắc nhiệm vụ · chính sách ${esc(JSON.stringify(d.policies || {}))}</p>`;
        }).catch(err => fail('#admin-routing', err));
        api.adminDeepl().then(d => {
          el.querySelector('#admin-deepl').textContent = d.configured
            ? `Đã cấu hình · đã dùng ${d.characterCount ?? '?'} / ${d.characterLimit ?? '?'} ký tự${d.exhausted ? ' · ĐÃ CẠN' : ''}${d.keyInvalid ? ' · khóa không hợp lệ' : ''}`
            : 'Chưa cấu hình khóa DeepL.';
        }).catch(err => fail('#admin-deepl', err));
        api.adminUsers().then(d => {
          el.querySelector('#admin-users').innerHTML = d.items?.length
            ? `<div style="overflow-x:auto"><table><thead><tr><th>Email</th><th>Tên</th><th>Vai trò</th><th>Khóa</th></tr></thead>
               <tbody>${d.items.slice(0, 100).map(u => `<tr><td>${esc(u.email)}</td><td>${esc(u.name)}</td><td>${esc(u.role)}</td><td>${u.blocked ? 'bị khóa' : '—'}</td></tr>`).join('')}</tbody></table></div>
               ${d.items.length > 100 ? `<p class="small muted">Hiển thị 100/${d.items.length} người dùng.</p>` : ''}`
            : 'Chưa có người dùng.';
        }).catch(err => fail('#admin-users', err));
        const manageForm = (selector, fn) => {
          el.querySelector(selector).onsubmit = async e => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.target).entries());
            try { await fn(data); toast('Đã lưu.'); ctx.rerender(); }
            catch (err) { fail('#admin-manage-result', err); }
          };
        };
        manageForm('#notice-form', data => api.adminNotice(data));
        manageForm('#source-form', data => api.adminSource(data));
        manageForm('#device-form', data => api.adminDeviceCheck(data));
      });
    } };
}
