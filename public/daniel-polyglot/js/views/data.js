import { S, esc, save, logAction, toast } from '../store.js';
import { LANGS, buildDictionary, lookup } from '../lessons.js';
import { api, currentUser } from '../api.js';

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function parseBulk(text) {
  text = text.trim(); if (!text) return { rows: [], errors: ['Chưa có dữ liệu.'] };
  if (text.startsWith('[') || text.startsWith('{')) {
    try {
      const data = JSON.parse(text);
      const arr = Array.isArray(data) ? data : data.items;
      if (!Array.isArray(arr)) return { rows: [], errors: ['JSON phải là mảng hoặc {items:[...]}.'] };
      return { rows: arr.map(r => ({ term: r.term || r.head || '', reading: r.reading || r.pinyin || r.ipa || '', vi: r.vi || r.meaning_vi || r.meaning || '', example: r.example || '', lang: r.lang || 'de' })), errors: [] };
    } catch (e) { return { rows: [], errors: ['JSON lỗi: ' + e.message] }; }
  }
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  const sep = lines[0].includes('\t') ? '\t' : ',';
  const rows = [], errors = [];
  lines.forEach((line, i) => {
    const cells = line.split(sep).map(c => c.trim().replace(/^"|"$/g, ''));
    if (i === 0 && /term|head|từ/i.test(cells[0])) return; // header
    if (cells.length < 2) { errors.push(`Dòng ${i + 1}: thiếu cột (cần term,reading,vi,example,lang).`); return; }
    rows.push({ term: cells[0], reading: cells[1] || '', vi: cells[2] || '', example: cells[3] || '', lang: cells[4] || 'de' });
  });
  return { rows, errors };
}

export function dataView() {
  const st = S();
  const items = st.customItems.map(it => `<tr><td class="${it.lang === 'zh' ? 'zh' : ''}">${esc(it.term)}</td><td>${esc(it.reading)}</td>
    <td>${esc(it.vi)}</td><td>${esc(LANGS[it.lang]?.name || it.lang)}</td>
    <td><button class="btn small ghost" type="button" data-del="${it.id}">Xóa</button></td></tr>`).join('');
  const trash = st.trash.map(it => `<tr><td>${esc(it.term)}</td><td class="small muted">${esc((it.deletedAt || '').slice(0, 10))} · giữ 30 ngày</td>
    <td><button class="btn small ghost" type="button" data-restore="${it.id}">Khôi phục</button>
    <button class="btn small ghost" type="button" data-purge="${it.id}">Xóa vĩnh viễn</button></td></tr>`).join('');
  return { html: `<section class="hero"><div class="eyebrow">Trung tâm dữ liệu · local-first</div><h1>Dữ liệu của anh</h1>
    <p>Thêm/xóa/nhập hàng loạt chạy thật trên máy này, có xem trước, chống trùng, thùng rác 30 ngày và hoàn tác.
    Đồng bộ tài khoản/máy chủ là giai đoạn sau.</p></section>
  <section class="card"><h2>Thêm một mục (Winner tự điền từ từ điển bài học → anh duyệt)</h2>
    <form id="add-form"><div class="grid2">
      <label>Từ/cụm<input name="term" required placeholder="vd: die Schicht / 上班 / shift"></label>
      <label>Ngôn ngữ<select name="lang">${Object.values(LANGS).map(l => `<option value="${l.code}">${esc(l.name)}</option>`).join('')}</select></label>
      <label>Phát âm (IPA/pinyin)<input name="reading"></label>
      <label>Nghĩa tiếng Việt<input name="vi"></label>
      <label>Ví dụ<input name="example"></label>
    </div>
    <button class="btn ghost" type="button" id="autofill">Tự điền từ từ điển bài học</button>
    <button class="btn" type="submit">Xem trước &amp; duyệt</button>
    <div id="add-preview" role="status"></div></form></section>
  <section class="card"><h2>Nhập hàng loạt CSV/JSON — 4 bước</h2>
    <ol class="small muted"><li>Dán dữ liệu hoặc chọn file</li><li>Phân tích &amp; xem trước</li>
    <li>Kiểm tra trùng/lỗi (diff)</li><li>Xác nhận nhập — có hoàn tác</li></ol>
    <label>Dữ liệu (CSV: term,reading,vi,example,lang — hoặc JSON mảng)
      <textarea id="bulk-text" placeholder="die Pause,,giờ nghỉ,Wir machen eine Pause.,de"></textarea></label>
    <label>Hoặc chọn file<input type="file" id="bulk-file" accept=".csv,.json,.tsv,.txt"></label>
    <button class="btn" type="button" id="bulk-analyze">Bước 2–3: Phân tích &amp; kiểm tra trùng/lỗi</button>
    <div id="bulk-preview" role="status"></div></section>
  <section class="card"><h2>Mục tự thêm (${st.customItems.length})</h2>
    ${items ? `<div style="overflow-x:auto"><table><thead><tr><th>Từ</th><th>Phát âm</th><th>Nghĩa</th><th>Tiếng</th><th></th></tr></thead><tbody>${items}</tbody></table></div>` : '<p class="muted">Chưa có mục tự thêm.</p>'}
    <p><button class="btn ghost" type="button" id="export-json">Xuất JSON (mục tự thêm + SRS + tiến độ)</button></p></section>
  <section class="card"><h2>Thùng rác (${st.trash.length})</h2>
    ${trash ? `<div style="overflow-x:auto"><table><tbody>${trash}</tbody></table></div>` : '<p class="muted">Thùng rác trống. Xóa mặc định vào đây 30 ngày, xóa vĩnh viễn là bước riêng.</p>'}</section>
  <section class="card"><h2>Nhật ký thay đổi</h2>
    ${st.log.length ? `<ul class="small">${st.log.slice(0, 20).map(l => `<li>${esc(l.at.slice(0, 16).replace('T', ' '))} — ${esc(l.text)}</li>`).join('')}</ul>` : '<p class="muted">Chưa có thay đổi nào.</p>'}</section>`,
    bind(el, ctx) {
      const form = el.querySelector('#add-form');
      el.querySelector('#autofill').onclick = () => {
        const term = form.term.value.trim();
        const hit = lookup(buildDictionary(S().customItems), term);
        if (!hit) { toast('Từ điển bài học chưa có từ này — anh điền tay, hoặc nhờ Winner trong ngăn kéo.'); return; }
        form.reading.value = hit.reading || ''; form.vi.value = hit.vi || '';
        form.example.value = hit.example || ''; form.lang.value = hit.lang || form.lang.value;
        toast('Đã tự điền — anh kiểm tra lại trước khi duyệt.');
      };
      form.onsubmit = e => {
        e.preventDefault();
        const item = { id: uid(), term: form.term.value.trim(), reading: form.reading.value.trim(),
          vi: form.vi.value.trim(), example: form.example.value.trim(), lang: form.lang.value };
        const dup = S().customItems.some(x => x.term.toLowerCase() === item.term.toLowerCase() && x.lang === item.lang);
        const pv = el.querySelector('#add-preview');
        pv.innerHTML = `<div class="notice">${dup ? '<strong class="bad">Trùng với mục đã có.</strong> ' : ''}
          Sẽ thêm: <strong>${esc(item.term)}</strong> (${esc(item.reading)}) — ${esc(item.vi)} · ${esc(LANGS[item.lang].name)}
          <br><button class="btn small" type="button" id="add-confirm" ${dup ? 'disabled' : ''}>Xác nhận thêm</button></div>`;
        pv.querySelector('#add-confirm')?.addEventListener('click', () => {
          S().customItems.unshift(item); logAction(`Thêm mục “${item.term}”`); save(); ctx.rerender();
          toast('Đã thêm mục.', () => { S().customItems = S().customItems.filter(x => x.id !== item.id); save(); ctx.rerender(); });
        });
      };
      el.querySelector('#bulk-file').onchange = async e => {
        const f = e.target.files[0]; if (f) el.querySelector('#bulk-text').value = await f.text();
      };
      el.querySelector('#bulk-analyze').onclick = () => {
        const { rows, errors } = parseBulk(el.querySelector('#bulk-text').value);
        const existing = new Set(S().customItems.map(x => x.lang + ':' + x.term.toLowerCase()));
        const seen = new Set(), fresh = [], dups = [];
        for (const r of rows) {
          if (!r.term || !r.vi) { errors.push(`Thiếu term hoặc nghĩa: “${r.term || '(trống)'}”`); continue; }
          if (!LANGS[r.lang]) r.lang = 'de';
          const k = r.lang + ':' + r.term.toLowerCase();
          if (existing.has(k) || seen.has(k)) dups.push(r); else { seen.add(k); fresh.push(r); }
        }
        const pv = el.querySelector('#bulk-preview');
        pv.innerHTML = `<div class="notice"><strong>Xem trước diff:</strong> ${fresh.length} mục mới sẽ thêm ·
          ${dups.length} trùng (bỏ qua) · ${errors.length} lỗi.
          ${errors.length ? `<ul class="small bad">${errors.slice(0, 10).map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
          ${fresh.length ? `<div style="overflow-x:auto"><table><thead><tr><th>Từ</th><th>Nghĩa</th><th>Tiếng</th></tr></thead>
            <tbody>${fresh.slice(0, 20).map(r => `<tr><td>${esc(r.term)}</td><td>${esc(r.vi)}</td><td>${esc(r.lang)}</td></tr>`).join('')}</tbody></table></div>
            ${fresh.length > 20 ? `<p class="small muted">… và ${fresh.length - 20} mục nữa.</p>` : ''}
            <button class="btn small" type="button" id="bulk-confirm">Bước 4: Xác nhận nhập ${fresh.length} mục</button>` : ''}</div>`;
        pv.querySelector('#bulk-confirm')?.addEventListener('click', () => {
          const snapshot = JSON.stringify(S().customItems);
          const added = fresh.map(r => ({ ...r, id: uid() }));
          S().customItems = [...added, ...S().customItems];
          S().lastImportUndo = snapshot; logAction(`Nhập hàng loạt ${added.length} mục`); save(); ctx.rerender();
          toast(`Đã nhập ${added.length} mục.`, () => { S().customItems = JSON.parse(snapshot); logAction('Hoàn tác nhập hàng loạt'); save(); ctx.rerender(); });
        });
      };
      el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
        const it = S().customItems.find(x => x.id === b.dataset.del); if (!it) return;
        if (!confirm(`Xóa “${it.term}”? Mục sẽ vào thùng rác 30 ngày, khôi phục được.`)) return;
        S().customItems = S().customItems.filter(x => x.id !== it.id);
        S().trash.unshift({ ...it, deletedAt: new Date().toISOString() });
        logAction(`Xóa vào thùng rác “${it.term}”`); save(); ctx.rerender();
        toast('Đã chuyển vào thùng rác.', () => {
          S().trash = S().trash.filter(x => x.id !== it.id); S().customItems.unshift(it); save(); ctx.rerender(); });
      });
      el.querySelectorAll('[data-restore]').forEach(b => b.onclick = () => {
        const it = S().trash.find(x => x.id === b.dataset.restore); if (!it) return;
        S().trash = S().trash.filter(x => x.id !== it.id);
        const { deletedAt, ...rest } = it; S().customItems.unshift(rest);
        logAction(`Khôi phục “${it.term}”`); save(); ctx.rerender();
      });
      el.querySelectorAll('[data-purge]').forEach(b => b.onclick = () => {
        const it = S().trash.find(x => x.id === b.dataset.purge); if (!it) return;
        if (!confirm(`Xóa VĨNH VIỄN “${it.term}”? Không khôi phục được.`)) return;
        S().trash = S().trash.filter(x => x.id !== it.id);
        logAction(`Xóa vĩnh viễn “${it.term}”`); save(); ctx.rerender();
      });
      el.querySelector('#export-json').onclick = () => {
        const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), customItems: S().customItems,
          srs: S().srs, progress: S().progress, goals: S().goals }, null, 2)], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = 'daniel-polyglot-export.json'; a.click(); URL.revokeObjectURL(a.href);
        logAction('Xuất JSON'); save();
      };
    } };
}

export function authView() {
  return { html: `<section class="hero"><div class="eyebrow">Tài khoản Daniel PolyGlot</div><h1>Đăng nhập</h1>
    <p id="auth-status" role="status">Đang kiểm tra phiên đăng nhập…</p></section>
    <section class="card" id="auth-card" hidden>
      <form id="auth-form"><label>Email<input name="email" type="email" required autocomplete="email"></label>
      <label>Mật khẩu<input name="password" type="password" required autocomplete="current-password"></label>
      <label>Tên hiển thị (chỉ khi đăng ký)<input name="name" autocomplete="name"></label>
      <p><button class="btn" type="submit" data-mode="login">Đăng nhập</button>
      <button class="btn ghost" type="submit" data-mode="register">Đăng ký mới</button>
      <button class="btn ghost" type="button" id="google-btn">Đăng nhập Google</button></p>
      <p class="small muted">Dùng đúng endpoint hiện có <code>/api/core/auth/*</code>. Magic link/passkey/2FA chưa có ở gateway — sẽ bổ sung, không giả lập.
      Lưu ý: Google callback hiện quay về giao diện cũ (<code>/#/</code>) cho tới khi cắt chuyển.</p></form></section>
    <section class="card" id="user-card" hidden></section>`,
    bind(el, ctx) {
      const status = el.querySelector('#auth-status');
      api.me().then(user => {
        if (user) {
          status.textContent = `Đã đăng nhập: ${user.name} (${user.email}) · vai trò ${user.role}`;
          const uc = el.querySelector('#user-card'); uc.hidden = false;
          uc.innerHTML = `<h2>Phiên của anh</h2><p class="muted">Winner AI và quản trị dùng phiên này.</p>
            <button class="btn ghost" type="button" id="logout-btn">Đăng xuất</button>
            ${user.role === 'admin' ? '<a class="btn" href="#/admin">Mở quản trị</a>' : ''}`;
          uc.querySelector('#logout-btn').onclick = async () => {
            try { await api.logout(); toast('Đã đăng xuất.'); ctx.rerender(); }
            catch (e) { toast(e.message); }
          };
        } else {
          status.textContent = 'Chưa đăng nhập (hoặc đang chạy bản tĩnh local, không có máy chủ). Học local vẫn dùng được; Winner AI cần đăng nhập.';
          el.querySelector('#auth-card').hidden = false;
        }
      });
      let mode = 'login';
      el.querySelectorAll('#auth-form [data-mode]').forEach(b => b.onclick = () => mode = b.dataset.mode);
      el.querySelector('#auth-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        try {
          const user = mode === 'login'
            ? await api.login(f.email.value.trim(), f.password.value)
            : await api.register(f.email.value.trim(), f.password.value, f.name.value.trim());
          toast(`Xin chào ${user.name}.`); ctx.rerender();
        } catch (err) { status.innerHTML = `<span class="bad">${esc(err.message)}</span>`; }
      };
      el.querySelector('#google-btn').onclick = async () => {
        try { await api.googleStart(); } catch (err) { status.innerHTML = `<span class="bad">${esc(err.message)}</span>`; }
      };
    } };
}

export function adminView() {
  return { html: `<section class="hero"><div class="eyebrow">Quản trị</div><h1>AI · CPU · Hàng đợi</h1>
    <p>Chỉ hiển thị số liệu thật từ gateway hiện có. Phần chưa có endpoint sẽ ghi rõ “chưa kết nối”, không bịa số.</p></section>
    <section class="card"><h2>Cấu hình core</h2><div id="admin-config" role="status">Đang tải /api/core/config…</div></section>
    <section class="card"><h2>Hồ AI (admin)</h2><div id="admin-ai" role="status">Đang kiểm tra quyền…</div></section>
    <section class="card"><h2>DeepL</h2><div id="admin-deepl" role="status">—</div>
      <p class="small muted">DeepL: 1.000.000 ký tự một lần tổng cộng, không phải hạn mức làm mới.</p></section>
    <section class="card"><h2>CPU Worker / hàng đợi việc nặng</h2>
      <p class="notice">Chưa kết nối: gateway hiện tại chưa có endpoint CPU/hàng đợi cho Daniel PolyGlot.
      Kiến trúc đã chốt: static/cache-first, Worker chỉ API mỏng, việc nặng (AI/TTS/STT/OCR) chạy ngoài Worker hoặc bất đồng bộ.
      Bảng CPU ms/request, lỗi 1102 và hàng đợi sẽ nối khi backend giai đoạn sau có endpoint — không hiển thị số giả ở đây.</p></section>`,
    bind(el) {
      api.config().then(cfg => {
        el.querySelector('#admin-config').innerHTML =
          `<table><tbody>${Object.entries(cfg).map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td>${esc(String(v))}</td></tr>`).join('')}</tbody></table>`;
      }).catch(e => el.querySelector('#admin-config').innerHTML =
        `<span class="bad">Chưa kết nối được /api/core/config: ${esc(e.message)}</span> (bản tĩnh local sẽ luôn như vậy).`);
      const aiBox = el.querySelector('#admin-ai'), deeplBox = el.querySelector('#admin-deepl');
      api.me().then(user => {
      if (!user) {
        aiBox.innerHTML = 'Chưa đăng nhập. <a href="#/auth">Đăng nhập</a> bằng tài khoản admin để xem hồ AI.';
        deeplBox.textContent = 'Chưa đăng nhập admin.';
        return;
      }
      if (user.role !== 'admin') {
        aiBox.textContent = `Tài khoản ${user.email} không phải admin — gateway sẽ từ chối (403).`;
        deeplBox.textContent = 'Chỉ admin xem được trạng thái DeepL.';
        return;
      }
      api.adminAiConfigs().then(d => {
        aiBox.innerHTML = d.items?.length
          ? `<div style="overflow-x:auto"><table><thead><tr><th>Nhãn</th><th>Provider</th><th>Model</th><th>Bật</th><th>Ưu tiên</th></tr></thead>
             <tbody>${d.items.map(i => `<tr><td>${esc(i.label)}</td><td>${esc(i.provider)}</td><td>${esc(i.model)}</td>
             <td>${i.enabled ? '✓' : '—'}</td><td>${esc(String(i.priority))}</td></tr>`).join('')}</tbody></table></div>
             <p class="small muted">Khóa API không bao giờ hiển thị ở trình duyệt.</p>`
          : 'Hồ AI trống.';
      }).catch(e => aiBox.innerHTML = `<span class="bad">${esc(e.message)}</span>`);
      api.adminDeepl().then(d => {
        deeplBox.textContent = d.configured
          ? `Đã cấu hình · đã dùng ${d.characterCount ?? '?'} / ${d.characterLimit ?? '?'} ký tự${d.exhausted ? ' · ĐÃ CẠN' : ''}`
          : 'Chưa cấu hình khóa DeepL.';
      }).catch(e => deeplBox.innerHTML = `<span class="bad">${esc(e.message)}</span>`);
      });
    } };
}
