import { S, esc, save, srsAdd, toast } from './store.js';
import { LANGS, LESSONS, buildDictionary, lookup, speak } from './lessons.js';
import { api, currentUser } from './api.js';
import { homeView, languagePickerView, programView, progressView } from './views/home.js';
import { lessonView } from './views/lesson.js';
import { listenLibraryView, listenPlayerView } from './views/video.js';
import { learnView, topicView } from './views/learn.js';
import { readingView } from './views/reading.js';
import { skillsView } from './views/skills.js';
import { dataView, authView, adminView } from './views/data.js';
import { initSync, syncPull } from './sync.js';

const main = document.getElementById('main');
let leaveFns = [];
const ctx = {
  save, rerender: () => render(),
  onLeave: fn => leaveFns.push(fn),
  openWinner: prompt => openWinner(prompt),
};
function applyPrefs() {
  document.documentElement.dataset.theme = S().theme;
  document.documentElement.style.setProperty('--font-scale', S().fontScale);
  document.body.dataset.lang = S().lang;
  document.querySelectorAll('[data-nav="learn"]').forEach(a => a.href = '#/learn/' + S().lang);
  document.querySelectorAll('[data-nav="read"]').forEach(a => a.href = '#/read/' + S().lang);
  updateLangBtn();
}
// Language button always opens the full language-picker page (Base44 image 1),
// never a small menu. Rail EN/中/DE jumps straight to that dashboard.
function updateLangBtn() {
  const label = document.getElementById('lang-btn-label');
  if (label) label.textContent = LANGS[S().lang]?.native || S().lang;
  document.querySelectorAll('[data-rail-lang]').forEach(b =>
    b.setAttribute('aria-current', b.dataset.railLang === S().lang ? 'true' : 'false'));
}
function openLanguagePicker(){ if(location.hash==='#/choose') render(); else location.hash='#/choose'; }
document.getElementById('lang-btn')?.addEventListener('click', openLanguagePicker);
document.querySelectorAll('[data-open-language-picker]').forEach(b=>b.addEventListener('click',openLanguagePicker));
document.querySelectorAll('[data-rail-lang]').forEach(b=>b.addEventListener('click',()=>{
  S().lang=b.dataset.railLang; save(); location.hash='#/dashboard/'+S().lang;
}));
window.addEventListener('daniel-polyglot-state', updateLangBtn);
function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const parts = h.split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  const [a, b, c] = parts;
  if (!a || a==='choose' || a==='languages') return { view: languagePickerView(), nav: 'choose' };
  if (a==='dashboard') { if(LANGS[b]){S().lang=b;save();} return {view:homeView(),nav:'home'}; }
  if (a==='home' || a==='today') return {view:homeView(),nav:'home'};
  // Học / lộ trình (curriculum). #/learn, #/hoc, #/learn/{lang}; legacy #/{lang} = program page.
  if (a === 'learn' || a === 'hoc') {
    if (LANGS[b]) { S().lang = b; save(); }
    return { view: learnView(LANGS[b] ? b : S().lang), nav: 'learn' };
  }
  if (LANGS[a] && !b) { S().lang = a; save(); return { view: programView(a), nav: 'learn' }; }
  if (a === 'lesson' && LANGS[b]) { S().lang = b; save(); return { view: lessonView(b), nav: 'learn' }; }
  if (a === 'topic' && LANGS[b] && c) { S().lang = b; save(); return { view: topicView(b, c), nav: 'learn' }; }
  // Đọc: #/read[/{lang}[/{id}]], #/doc alias.
  if (a === 'read' || a === 'doc') {
    const lang = LANGS[b] ? b : S().lang;
    if (LANGS[b]) { S().lang = b; save(); }
    return { view: readingView(lang, LANGS[b] ? c : b), nav: 'read' };
  }
  // Nghe = nghe bằng video. #/listen, #/nghe; legacy #/video[/{id}] redirects
  // to the same Nghe library/player (no separate Video page).
  if (a === 'video') {
    const target = b ? `#/listen/${encodeURIComponent(b)}` : '#/listen';
    if (location.hash !== target) history.replaceState(null, '', target);
    return b ? { view: listenPlayerView(b), nav: 'listen' } : { view: listenLibraryView(), nav: 'listen' };
  }
  if (a === 'listen' || a === 'nghe') {
    return b ? { view: listenPlayerView(b), nav: 'listen' } : { view: listenLibraryView(), nav: 'listen' };
  }
  const skillAliases={vocab:'overview',review:'srs','on-tap':'srs',speak:'pronunciation',noi:'pronunciation',write:'writing',viet:'writing',exam:'mock','thi-thu':'mock'};
  if (skillAliases[a]) return {view:skillsView(skillAliases[a]),nav:a};
  if (a === 'skills' || a === 'luyen-tap') return { view: skillsView(b || 'overview'), nav: 'skills' };
  if (a === 'progress') return { view: progressView(), nav: 'progress' };
  if (a === 'data' || a==='library' || a==='trash') return { view: dataView(), nav: a==='trash'?'trash':'data' };
  if (a === 'admin') return { view: adminView(), nav: 'admin' };
  if (a === 'auth' || a==='settings') return { view: authView(), nav: 'auth' };
  return { view: languagePickerView(), nav: 'choose' };
}
const scrollByHash=new Map(); let lastHash=location.hash;
function render() {
  scrollByHash.set(lastHash, window.scrollY);
  leaveFns.forEach(f => { try { f(); } catch {} }); leaveFns = [];
  speechSynthesis?.cancel();
  const { view, nav } = route();
  applyPrefs();
  main.innerHTML = view.html;
  view.bind?.(main, ctx);
  document.querySelectorAll('[data-nav]').forEach(a =>
    a.getAttribute('data-nav') === nav ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  main.classList.remove('route-enter'); void main.offsetWidth; main.classList.add('route-enter');
  document.body.dataset.route=nav;
  main.focus({ preventScroll: true });
  window.scrollTo(0, scrollByHash.get(location.hash)||0); lastHash=location.hash;
}
window.addEventListener('hashchange', render);

// theme + font size
document.getElementById('theme-btn').onclick = () => { S().theme = S().theme === 'dark' ? 'light' : 'dark'; save(); applyPrefs(); };
document.getElementById('font-btn').onclick = () => {
  S().fontScale = S().fontScale >= 1.2 ? 1 : Math.round((S().fontScale + 0.1) * 10) / 10; save(); applyPrefs();
  toast(`Cỡ chữ ${Math.round(S().fontScale * 100)}%`);
};

// --- Winner drawer (real AI via existing gateway; graceful errors, no fake replies) ---
const drawer = document.getElementById('winner-drawer');
const msgs = document.getElementById('winner-msgs');
function addMsg(text, who) {
  const d = document.createElement('div'); d.className = 'msg ' + who; d.textContent = text;
  msgs.append(d); msgs.scrollTop = msgs.scrollHeight; return d;
}
function openWinner(prefill) {
  drawer.classList.add('open'); drawer.setAttribute('aria-hidden', 'false');
  if (!msgs.children.length) addMsg('Chào anh, em là Winner. Em giúp giải thích, đóng vai, chữa bài theo bài đang học. Cần đăng nhập để gọi AI thật.', 'winner');
  const input = document.getElementById('winner-input');
  if (prefill) input.value = prefill;
  input.focus();
}
function closeWinner() { drawer.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true'); }
document.querySelectorAll('[data-open-winner]').forEach(b => b.onclick = () => openWinner());
document.getElementById('winner-close').onclick = closeWinner;
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeWinner(); hidePopup();  } });
document.getElementById('winner-form').onsubmit = async e => {
  e.preventDefault();
  const input = document.getElementById('winner-input');
  const text = input.value.trim(); if (!text) return;
  input.value = ''; addMsg(text, 'me');
  const lang = S().lang, L = LESSONS[lang];
  if (!currentUser) await api.me();
  if (!currentUser) {
    addMsg('Anh chưa đăng nhập nên em chưa gọi được AI thật (gateway yêu cầu phiên đăng nhập). Vào mục Tài khoản để đăng nhập, rồi hỏi lại em nhé. Em không trả lời giả khi chưa kết nối.', 'winner');
    return;
  }
  const wait = addMsg('Winner đang nghĩ…', 'winner');
  try {
    const reply = await api.askWinner(
      `Bạn là Winner, bạn học AI của Daniel PolyGlot. Học viên đang học ${LANGS[lang].name} (${L.level}), bài “${L.title}”. ` +
      'Trả lời bằng tiếng Việt là chính, ví dụ bằng ngôn ngữ đích kèm nghĩa. Ngắn gọn, cụ thể, không bịa chính sách thi. Không trả JSON thô.',
      text);
    wait.textContent = reply || '(AI trả về rỗng — thử hỏi lại ngắn hơn.)';
  } catch (err) {
    wait.textContent = err.status === 401
      ? 'Phiên đăng nhập đã hết hạn. Anh đăng nhập lại ở mục Tài khoản rồi hỏi em tiếp nhé.'
      : `Chưa gọi được AI: ${err.message} Bài học local vẫn dùng bình thường.`;
  }
};

// --- Word lookup popup (click word anywhere + text selection) ---
let popup = null;
function hidePopup() { popup?.remove(); popup = null; }
function showLookup(raw, lang, x, y) {
  hidePopup();
  const dict = buildDictionary(S().customItems);
  let hit = lookup(dict, raw);
  if (!hit && lang === 'zh' && raw.length > 1) { // longest-prefix match for Chinese compounds
    for (let n = raw.length - 1; n >= 1 && !hit; n--) hit = lookup(dict, raw.slice(0, n));
  }
  popup = document.createElement('div'); popup.className = 'popup'; popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-label', `Tra từ ${raw}`);
  popup.style.left = Math.min(x, innerWidth - 356) + 'px';
  popup.style.top = Math.min(y + 14, innerHeight - 260) + 'px';
  popup.innerHTML = hit
    ? `<strong class="${hit.lang === 'zh' ? 'zh' : ''}" style="font-size:1.15rem">${esc(hit.term)}</strong>
       <span class="pinyin">${esc(hit.reading || '')}</span> <span class="muted small">${esc(hit.pos || '')} · ${esc(LANGS[hit.lang]?.name || '')}</span>
       <p style="margin:.4rem 0"><strong>${esc(hit.vi)}</strong></p>
       ${hit.colloc ? `<p class="small muted">Cụm: <em>${esc(hit.colloc)}</em></p>` : ''}
       ${hit.example ? `<p class="small ${hit.lang === 'zh' ? 'zh' : ''}">${esc(hit.example)}<br><span class="muted">${esc(hit.exVi || '')}</span></p>` : ''}
       <button class="btn small" type="button" data-pop-speak>▶ Nghe</button>
       <button class="btn small ghost" type="button" data-pop-srs>+ SRS</button>
       <button class="btn small ghost" type="button" data-pop-winner>Hỏi Winner</button>
       <button class="btn small ghost" type="button" data-pop-close aria-label="Đóng">✕</button>`
    : `<strong>${esc(raw)}</strong><p class="muted small">Chưa có trong từ điển bài học hiện tại.
       Anh có thể thêm vào Trung tâm dữ liệu hoặc hỏi Winner (cần đăng nhập).</p>
       <button class="btn small" type="button" data-pop-speak>▶ Nghe phát âm</button>
       <button class="btn small ghost" type="button" data-pop-winner>Hỏi Winner</button>
       <button class="btn small ghost" type="button" data-pop-close aria-label="Đóng">✕</button>`;
  document.body.append(popup);
  popup.querySelector('[data-pop-close]').onclick = hidePopup;
  popup.querySelector('[data-pop-speak]').onclick = () => speak(hit ? hit.term.replace(/\s*\/.*$/, '') : raw, hit?.lang || lang);
  popup.querySelector('[data-pop-srs]')?.addEventListener('click', () => {
    toast(srsAdd(`${hit.lang}-v-${hit.term}`, hit.lang, hit.term, `${hit.vi} · ${hit.example || ''}`) ? 'Đã lưu vào SRS.' : 'Thẻ đã có trong SRS.');
  });
  popup.querySelector('[data-pop-winner]').onclick = () => { hidePopup(); openWinner(`Giải thích từ/cụm “${raw}” trong ngữ cảnh bài đang học: nghĩa, cách dùng, 2 ví dụ kèm nghĩa tiếng Việt.`); };
}
document.addEventListener('click', e => {
  const w = e.target.closest?.('[data-word]');
  if (w) { showLookup(w.dataset.word, w.dataset.lang || S().lang, e.clientX, e.clientY); return; }
  if (popup && !e.target.closest('.popup')) hidePopup();
  const sp = e.target.closest?.('[data-speak]');
  if (sp) speak(sp.dataset.speak, sp.dataset.speakLang || S().lang);
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-word]')) {
    e.preventDefault(); const r = e.target.getBoundingClientRect();
    showLookup(e.target.dataset.word, e.target.dataset.lang || S().lang, r.left, r.bottom);
  }
});
document.addEventListener('mouseup', e => {
  const sel = getSelection()?.toString().trim();
  if (sel && sel.length >= 2 && sel.length <= 60 && !e.target.closest('.popup, input, textarea')) {
    showLookup(sel, S().lang, e.clientX, e.clientY);
  }
});

// Auth status: no name/email in learning chrome. After login, show picker.
initSync(document.getElementById('auth-chip'));
document.getElementById('logout-btn')?.addEventListener('click', async()=>{
  try{await api.logout(); toast('Đã đăng xuất.'); location.hash='#/auth'; render();}catch(err){toast(err.message);}
});
api.me().then(async user => {
  const el=document.getElementById('auth-chip');
  if(el) el.textContent=user?'Đã đăng nhập':'Chưa đăng nhập';
  const logout=document.getElementById('logout-btn'); if(logout) logout.hidden=!user;
  if(user && await syncPull()) render();
  if(user && (!location.hash || location.hash==='#/' || location.hash==='#/auth')) location.hash='#/choose';
});
if ('serviceWorker' in navigator) {
  let swReloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const key = 'daniel-polyglot-sw-reloaded-20270103-ui2';
    if (swReloading || sessionStorage.getItem(key)) return;
    swReloading = true;
    sessionStorage.setItem(key, '1');
    location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then(reg => reg.update())
    .catch(err => console.warn('SW chưa đăng ký được:', err.message));
}
render();
