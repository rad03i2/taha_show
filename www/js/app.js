// نقطة الدخول: التوجيه، الرسم، الأحداث، زر الرجوع، المظهر
import { debounce } from './util.js';
import * as S from './store.js';
import { applyDigits, closeSheet, sheetOpen, icon, toast, hideToast, banner } from './ui.js';
import { nav } from './nav.js';
import { routes, ui, resetViewState, viewSnapshot, restoreView, cabinetList, subsList, phonesList, loginView, loadingView, chatListHtml } from './views.js';
import { actions, handleSubmit, holdInfo, holdDone, updateSheet, tableTap, tableHold } from './forms.js';
import { mountTable, tableBusy, tableRefresh } from './table.js';
import { silentCheck } from './update.js';
import * as SY from './sync.js';
import { initHold, hold } from './hold.js';
import { unlockAudio, wireTapSounds, sfx } from './fx.js';
import { ACT, FORM, ROUTE } from './perms.js';
import { mountRequest } from './request.js';
import { startWatch, askPowerOnce, pushCardHtml, hasNative, takeRoute } from './push.js';
import { initLock } from './lock.js';

const $view = document.getElementById('view');
const $tabs = document.getElementById('tabbar');
const TABS = [['home', 'الرئيسية', 'home', '/home'], ['subs', 'المشتركون', 'users', '/subs'], ['debts', 'الديون', 'wallet', '/debts'], ['notes', 'الملاحظات', 'note', '/notes'], ['more', 'المزيد', 'sliders', '/more']];
const ROOTS = new Set(['home', 'subs', 'debts', 'notes', 'more', '']);

function parse() {
  const h = (location.hash || '#/home').replace(/^#\/?/, '');
  const [name, id] = h.split('/');
  return { name: name || 'home', id };
}

let lastRoute = ''; let liveOff = null; let anchorBack = false;
let current = null;
const scrolls = new Map(); const trail = []; const viewStates = new Map();
// الفلاتر ثابتة لكل شاشة: تبقى حتى لو خرجت للرئيسية ورجعت (وبعد إعادة فتح التطبيق)
const PKEYS = ['filter', 'gfilter', 'dfilter', 'pfilter'];
const loadPers = () => { try { return JSON.parse(localStorage.getItem('gl.vf') || '{}') || {}; } catch (e) { return {}; } };
function savePers(name) {
  if (!name) return;
  const all = loadPers(); all[name] = Object.fromEntries(PKEYS.map((k) => [k, ui[k]]));
  try { localStorage.setItem('gl.vf', JSON.stringify(all)); } catch (e) { /* ممتلئ */ }
}
function applyPers(name) {
  const p = loadPers()[name]; if (!p) return;
  PKEYS.forEach((k) => { if (k in p) ui[k] = p[k]; });
  if (ui.gfilter !== 'all' && !S.live('generators').some((g) => g.id === ui.gfilter)) ui.gfilter = 'all'; // مولدة محذوفة
}
function renderTabs(active, hidden) {
  $tabs.hidden = hidden;
  document.documentElement.classList.toggle('no-tabs', !!hidden); // على التابلت الأفقي يتحوّل الشريط إلى عمود جانبي، فيحتاج المحتوى لمعرفة إخفائه
  $tabs.innerHTML = TABS.map(([k, t, ic, to]) => {
    const nb = k === 'notes' ? S.ix().notesOpen : k === 'more' ? S.unread() + S.chatUnread() : 0;
    const badge = nb ? `<i class="badge">${nb}</i>` : '';
    return `<a class="tab ${k === active ? 'on' : ''}" href="#${to}"><span class="tab-ic">${icon(ic)}${badge}</span><span>${t}</span></a>`;
  }).join('');
  applyDigits($tabs);
}

function render(keepScroll) {
  const r = parse();
  const key = `${r.name}/${r.id || ''}`;
  const changed = key !== lastRoute;
  let y = keepScroll && !changed ? window.scrollY : 0;
  if (changed) {
    // العودة لصفحة سابقة تستعيد موضع التمرير فيها
    if (lastRoute) { scrolls.set(lastRoute, window.scrollY); viewStates.set(lastRoute, viewSnapshot()); savePers(lastRoute.split('/')[0]); }
    const back = trail.length > 1 && trail[trail.length - 2] === key;
    if (back) { trail.pop(); y = scrolls.get(key) || 0; } else { trail.push(key); if (trail.length > 60) trail.shift(); }
    resetViewState(); applyPers(r.name); if (back) restoreView(viewStates.get(key)); lastRoute = key;
    anchorBack = back;
  }
  if (liveOff) { liveOff(); liveOff = null; }
  const gate = SY.gateRequired(); const wait = !gate && SY.loading();
  const need = ROUTE[r.name];
  const fn = gate ? loginView : wait ? loadingView : (need && !SY.can(need)) ? routes.home : routes[r.name] || routes.home;
  if (!gate && !wait && r.name === 'log') S.clearUnread();
  const out = fn({ id: r.id });
  current = out; savePers(r.name);
  $view.innerHTML = out.html;
  $view.className = `view ${out.bare ? 'bare' : ''} ${changed ? 'enter' : ''}`;
  applyDigits($view);
  renderTabs(out.tab, !!out.bare);
  document.title = 'حسابات المولدة';
  window.scrollTo(0, y);
  // العودة من مشترك فُتح من قائمة: نُبقي صفّه في الموضع نفسه على الشاشة إن كان ما زال في القائمة
  if (anchorBack && ui.openedSub) {
    anchorBack = false; const el = $view.querySelector(`.srow[data-id="${ui.openedSub.id}"]`);
    if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - ui.openedSub.top));
  }
  mountLive(out.live);
  applyPerms();
  fillPush();
  if (out.live === 'team' && !SY.teamList()) SY.loadTeam();
  if (!gate && !wait && (r.name === 'more' || r.name === 'chat')) SY.loadRoster(); // قائمة الفريق تُحدَّث عند فتح «المزيد» والدردشة
  applyTheme();
}

// دمج التحديثات المتتابعة في رسم واحد، وتأجيلها أثناء الكتابة أو الضغط المطوّل حتى لا تضيع لمسة المستخدم
let rafId = 0; let wantKeep = true; let wantSoft = true; let deferred = false;
const typing = () => { const a = document.activeElement; return !!(a && $view.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
// soft=true للتحديثات القادمة من المزامنة: تُؤجَّل أثناء الكتابة أو الضغط المطوّل. أما أفعال المستخدم نفسه فتُرسم فورًا.
function schedule(keep = true, soft = false) {
  wantKeep = wantKeep && keep; wantSoft = wantSoft && soft;
  if (rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = 0; const k = wantKeep; const sf = wantSoft; wantKeep = true; wantSoft = true;
    const rt = parse();
    if (!SY.gateRequired() && !SY.loading() && lastRoute === `${rt.name}/${rt.id || ''}`) {
      // الدردشة: نحدّث قائمة الرسائل فقط كي لا تضيع الكتابة. طلب التعديل: لا يُعاد رسمه من المزامنة
      if (rt.name === 'request' && sf) return;
      if (rt.name === 'chat') { const l = document.getElementById('chat-list'); if (l) { const nb = window.innerHeight + window.scrollY >= document.body.scrollHeight - 140; l.innerHTML = chatListHtml(rt.id); applyDigits(l); S.chatMarkRead(rt.id); if (nb) window.scrollTo(0, 1e7); return; } }
    }
    if (k && sf && (hold.active || typing() || tableBusy())) { deferred = true; return; }
    deferred = false; render(k);
  });
}
const flushDeferred = () => setTimeout(() => { if (deferred && !hold.active && !typing() && !tableBusy()) schedule(true, false); }, 450);
document.addEventListener('focusout', flushDeferred);
document.addEventListener('pointerup', flushDeferred);

// إخفاء الأزرار المقابلة للصلاحيات الموقوفة (تُشتق من جدول perms.js)
let permSig = '';
function applyPerms() {
  const off = ['pay', 'subs', 'debts', 'notes', 'books', 'data', 'mgr'].filter((k) => !SY.can(k));
  const sig = off.join(',');
  if (sig === permSig) return; permSig = sig;
  const sels = [];
  for (const k of off) {
    Object.keys(ACT).filter((a) => ACT[a] === k).forEach((a) => sels.push(`[data-act="${a}"]`));
    Object.keys(ROUTE).filter((r) => ROUTE[r] === k).forEach((r) => sels.push(`[data-to="/${r}"]`));
  }
  let st = document.getElementById('perm-css');
  if (!st) { st = document.createElement('style'); st.id = 'perm-css'; document.head.appendChild(st); }
  st.textContent = sels.length ? `${sels.join(',')}{display:none!important}` : '';
}
// بطاقة الإشعارات خارج التطبيق في «المزيد» (أندرويد فقط)
async function fillPush() {
  const slot = document.getElementById('push-slot');
  if (!slot || !hasNative()) return;
  const h = await pushCardHtml();
  if (document.getElementById('push-slot') === slot) slot.innerHTML = h;
}

function mountLive(kind) {
  if (!kind) return;
  if (kind === 'chat') { S.chatMarkRead(parse().id); window.scrollTo(0, 1e7); return; }
  if (kind === 'request') { liveOff = mountRequest(document.getElementById('req-main')); return; }
  if (kind === 'table') {
    mountTable(document.getElementById('tbl'), { year: ui.tyear, onTap: tableTap, onHold: tableHold, query: () => ui.tq });
    const tq = document.getElementById('tq');
    if (tq) tq.addEventListener('input', debounce(() => { ui.tq = tq.value; tableRefresh(); }, 80));
    return;
  }
  const q = document.getElementById('q');
  const list = document.getElementById('list');
  if (kind === 'import') {
    const ta = document.getElementById('imp-text'); const prev = document.getElementById('imp-prev');
    if (ta) ta.addEventListener('input', () => {
      const { rows, bad } = S.parseQuick(ta.value);
      prev.innerHTML = ta.value.trim() ? `<span class="chip paid">${rows.length} سطر صالح</span>${bad.length ? `<span class="chip debt">${bad.length} غير مفهوم</span>` : ''}` : '';
      applyDigits(prev);
    });
    return;
  }
  if (!q || !list) return;
  q.addEventListener('input', debounce(() => {
    ui.q = q.value; ui.limit = 60;
    list.innerHTML = kind === 'cab' ? cabinetList(list.dataset.cab) : kind === 'phones' ? phonesList() : subsList();
    applyDigits(list);
  }, 70));
}

function applyTheme() {
  const t = S.settings().theme;
  try { localStorage.setItem('gl.theme', t); } catch (e) { /* لا شيء */ }
  if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.dataset.theme = t;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  const P = window.Capacitor && window.Capacitor.Plugins;
  try {
    if (P && P.StatusBar) { P.StatusBar.setStyle({ style: 'DARK' }); P.StatusBar.setBackgroundColor({ color: dark ? '#0A1424' : '#0A2342' }); }
  } catch (e) { /* لا شيء */ }
}

/* ───────── حالة المزامنة دون اتصال ───────── */
// عند انقطاع الإنترنت تبقى التغييرات محفوظة على الجهاز وتُرفع تلقائيًا فور عودة الاتصال. هذه الشارة تُطمئن المستخدم فقط.
const $pill = document.createElement('div'); $pill.id = 'syncpill'; $pill.hidden = true; $pill.setAttribute('role', 'status');
document.getElementById('app').appendChild($pill);
const plural = (n) => (n === 1 ? 'تغيير واحد' : n === 2 ? 'تغييران' : n <= 10 ? `${n} تغييرات` : `${n} تغييرًا`);
let pillWasOff = 0; let pillFlash = 0; let pillRaf = 0;
function updatePill() {
  pillRaf = 0;
  if (!SY.user() || SY.loading() || SY.gateRequired()) { $pill.hidden = true; return; }
  const st = SY.status();
  if (st.state === 'err') {
    const n = S.pendingCount(); pillWasOff = Math.max(pillWasOff, n);
    clearTimeout(pillFlash);
    $pill.className = 'off';
    $pill.textContent = `${/اتصال بالإنترنت/.test(st.err) ? 'لا يوجد اتصال' : 'تعذّر الاتصال بالخادم'}${n ? ` · ${plural(n)} محفوظة وتُرفع تلقائيًا` : ''}`;
    $pill.hidden = false; applyDigits($pill); return;
  }
  if (st.state === 'ok' && pillWasOff && !$pill.hidden) {
    pillWasOff = 0; $pill.className = 'ok'; $pill.textContent = '✓ تمت مزامنة التغييرات'; applyDigits($pill);
    clearTimeout(pillFlash); pillFlash = setTimeout(() => { $pill.hidden = true; }, 2600); return;
  }
  if (st.state === 'ok') { pillWasOff = 0; if ($pill.className !== 'ok') $pill.hidden = true; }
}
const askPill = () => { if (!pillRaf) pillRaf = requestAnimationFrame(updatePill); };

/* ───────── الأحداث ───────── */
// الضغط المطوّل على رابط/أيقونة في WebView أندرويد يبدأ «سحب الرابط» ويُظهر عنوانه (https://localhost/#/…): نمنعه ونُبقي القائمة السياقية للحقول فقط
document.addEventListener('dragstart', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => { if (!(e.target.closest && e.target.closest('input,textarea,[contenteditable="true"]'))) e.preventDefault(); });
// نزع href الروابط الداخلية لحظة اللمس: دونه لا يرى WebView «رابطًا» فلا يُظلِّل نصه ولا يعرض عنوانه عند الضغط المطوّل؛ والتنقل يتولاه مستمع النقر
const stripHref = (e) => { const a = e.target.closest && e.target.closest('a[href^="#"]'); if (a) { a.dataset.href = a.getAttribute('href'); a.removeAttribute('href'); } };
document.addEventListener('touchstart', stripHref, { capture: true, passive: true });
document.addEventListener('pointerdown', stripHref, true);
document.addEventListener('click', (e) => {
  const lk = e.target.closest('a[data-href]');
  if (lk && !lk.dataset.act) { e.preventDefault(); location.hash = lk.dataset.href; return; }
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  const need = ACT[el.dataset.act];
  if (need && !SY.can(need)) { toast('ليست لديك صلاحية لهذا الإجراء'); return; }
  if (el.dataset.close && sheetOpen()) { const snap = { dataset: { ...el.dataset } }; closeSheet(); setTimeout(() => fn(snap), 230); return; }
  fn(el, e);
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const fneed = FORM[f.dataset.form];
  if (fneed && !SY.can(fneed)) { toast('ليست لديك صلاحية لهذا الإجراء'); return; }
  if (f.dataset.form === 'prompt') { const fd = new FormData(f); const ok = f._save(fd.get('v')); if (ok !== false) closeSheet(); return; }
  handleSubmit(f);
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-step]');
  if (!b) return;
  const inp = b.parentElement.querySelector('input');
  const v = parseFloat(String(inp.value).replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 1632)) || 0;
  inp.value = Math.max(0.5, Math.round((v + Number(b.dataset.step)) * 2) / 2);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
// مستوى الصوت: أثناء السحب نحدّث القيمة فقط، وعند الإفلات نحفظ ونُسمعك نقرة
document.addEventListener('input', (e) => {
  const r = e.target.closest && e.target.closest('[data-vol]'); if (!r) return;
  S.settings().volume = r.value / 100;
  const v = document.getElementById('vol-v'); if (v) v.textContent = `${r.value}%`;
});
document.addEventListener('change', (e) => {
  const r = e.target.closest && e.target.closest('[data-vol]'); if (!r) return;
  S.setSetting('volume', r.value / 100); sfx.preview('pay');
});

window.addEventListener('hashchange', () => { hideToast(); while (closeSheet()); cancelAnimationFrame(rafId); rafId = 0; render(false); });
nav.rerender = () => schedule(true);
S.onChange((src) => { schedule(true, src === 'remote'); if (SY.status().state === 'err') askPill(); });

/* ───────── أندرويد: زر الرجوع ───────── */
function wireNative() {
  const C = window.Capacitor; const P = C && C.Plugins;
  if (!(C && C.isNativePlatform && C.isNativePlatform() && P && P.App)) return;
  let lastBack = 0;
  P.App.addListener('backButton', () => {
    if (closeSheet()) return;
    const r = parse();
    if (!ROOTS.has(r.name)) return history.back();
    if (r.name !== 'home' && r.name !== '') return nav.go('/home');
    const now = Date.now();
    if (now - lastBack < 1800) return P.App.exitApp();
    lastBack = now; toast('اضغط رجوع مرة أخرى للخروج');
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) S.flush(); });
  P.App.addListener('pause', () => S.flush());
}

(async function boot() {
  initLock(); // قفل التطبيق أولًا: يغطي الشاشة فورًا قبل تحميل أي بيانات
  await S.load();
  if (!location.hash) history.replaceState(null, '', '#/home');
  wireNative();
  unlockAudio(); wireTapSounds();
  initHold({ info: holdInfo, onDone: holdDone });
  SY.onStatus(() => {
    askPill();
    if (parse().name === 'handover') return schedule(true, true);
    if (parse().name === 'team' || SY.gateRequired() || SY.loading() || document.querySelector('.welcome, .login')) schedule(true);
  });
  render(false);
  const sp = document.getElementById('splash');
  if (sp) { sp.classList.add('out'); setTimeout(() => sp.remove(), 260); }
  setTimeout(() => SY.start(), 250); // بعد أول رسم: لا نؤخر ظهور الشاشة
  if (SY.user()) setTimeout(() => startWatch({ ask: true }).then(() => setTimeout(askPowerOnce, 1500)), 1200);
  takeRoute();
  if (hasNative()) setTimeout(async () => { const u = await silentCheck(); if (u) banner({ title: 'تحديث جديد متوفر', body: `الإصدار ${u.build} جاهز. اضغط لتنزيله وتثبيته.`, ic: 'download', onTap: () => updateSheet(u) }); }, 4000);
  let lastWatch = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    takeRoute();
    // عند عودة التطبيق نتأكد أن خدمة التنبيهات حيّة (قد تكون الشركة المصنّعة أنهتها)
    if (SY.user() && Date.now() - lastWatch > 30000) { lastWatch = Date.now(); startWatch({ ask: false }); }
  });
  window.__gl = { S, ui, nav, SY }; // للاختبار والتشخيص
})();
