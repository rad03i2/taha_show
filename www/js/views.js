import { portrait } from './photos.js';
// الشاشات: كل دالة تعيد { html, tab } ويُركَّب الناتج في #view
import * as SY from './sync.js';
import { esc, fmtNum, ymNow, ymLabel, ymAdd, ymParse, MONTHS, timeAgo, seenText, normDigits, shortGen, shortPhase, iqPhone } from './util.js';
import * as S from './store.js';
import { icon, money, moneyShort, ring, bar, empty, chip } from './ui.js';
import { SOUNDS } from './fx.js';
import { personAvatar } from './avatars.js';
import { PERMS } from './perms.js';
import { currentBuild } from './update.js';
import { printerName } from './print.js';
import { lockSummary } from './lock.js';

const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
// تاريخ ووقت مصغّران يتسعان داخل مربع الشهر: سطر للتاريخ (سنة/شهر/يوم) وسطر للساعة
const stampLines = (ts) => {
  if (!ts) return '';
  const d = new Date(ts); const p = (n) => String(n).padStart(2, '0');
  return `<em class="at">${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())}</em><em class="at">${p(d.getHours())}:${p(d.getMinutes())}</em>`;
};

export const ui = {
  ym: ymNow(), phase: {}, q: '', filter: 'all', gfilter: 'all', dfilter: 'top', year: new Date().getFullYear(),
  notesTab: 'open', limit: 60, pyear: new Date().getFullYear(), tyear: new Date().getFullYear(), tblEdit: false, tq: '', tsearch: false, pfilter: 'all',
};
// حالة التصفية/البحث لكل شاشة: تُحفظ عند مغادرتها وتُستعاد عند الرجوع إليها (زر الرجوع)
const VIEW_KEYS = ['q', 'filter', 'dfilter', 'limit', 'pfilter', 'gfilter'];
export const viewSnapshot = () => Object.fromEntries(VIEW_KEYS.map((k) => [k, ui[k]]));
export const restoreView = (snap) => { if (snap) VIEW_KEYS.forEach((k) => { if (k in snap) ui[k] = snap[k]; }); };
export const resetViewState = () => { ui.q = ''; ui.filter = 'all'; ui.dfilter = 'top'; ui.limit = 60; ui.tblEdit = false; ui.tq = ''; ui.tsearch = false; ui.hvPw = ''; ui.pfilter = 'all'; };

const HUES = [212, 160, 28, 280, 340, 190, 100, 250];
export const avatar = (name) => {
  const ch = [...String(name || '؟').replace(/^ال/, '').trim()][0] || '؟';
  const h = HUES[(String(name || '').charCodeAt(0) || 0) % HUES.length];
  return `<span class="av" style="--h:${h}">${esc(ch)}</span>`;
};
export const subscriberAvatar = s => portrait(s.photo) || avatar(s.name);
export const statusChip = (sub) => { const s = S.statusOf(sub); return chip(s.k, s.text); };
export const NOTE_TYPES = {
  broken: { t: 'واير مقطوع', ic: 'cut', c: 'bad' },
  float: { t: 'جوزة طافية', ic: 'alert', c: 'warn' },
  faulty: { t: 'جوزة عاطلة', ic: 'alert', c: 'bad' },
  opened: { t: 'جوزة مفتوحة', ic: 'bolt', c: 'warn' },
  visit: { t: 'متابعة / زيارة', ic: 'user', c: 'info' }, // قديم: يبقى للعرض فقط، لا يُعرض عند الإضافة
  other: { t: 'ملاحظة', ic: 'note', c: 'info' },
};
// الأنواع المتاحة عند إضافة ملاحظة جديدة فقط
export const NOTE_ADD = ['broken', 'float', 'faulty', 'opened', 'other'];
export const CONN_STATES = { ok: 'سليمة', float: 'طافية', faulty: 'عاطلة', broken: 'مقطوع' };

const appbar = ({ title, sub = '', back = true, actions = '', extra = '' }) => `
<header class="appbar">
  <div class="ab-row">
    ${back ? `<button class="ab-btn" data-act="back" aria-label="رجوع">${icon('back')}</button>` : `<div class="brand">${icon('bolt')}</div>`}
    <div class="ab-title"><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div>
    <div class="ab-actions">${actions}</div>
  </div>
  ${extra}
</header>`;
const abBtn = (act, ic, label, extra = '') => `<button class="ab-btn" data-act="${act}" ${extra} aria-label="${esc(label)}">${icon(ic)}</button>`;
const bellBtn = () => { const n = S.unread(); return `<button class="ab-btn bell" data-act="go" data-to="/log" aria-label="الإشعارات">${icon('bell')}${n ? `<i class="badge">${n > 99 ? '99+' : n}</i>` : ''}</button>`; };
const DEBT_LABEL = { debt: 'دين', payment: 'تسديد دين', credit: 'طلب المشترك', refund: 'سدّدنا له' };
const DEBT_TONE = { debt: 'bad', payment: 'ok', credit: 'warn', refund: 'ok' };
const tile = (ic, label, val) => `<div class="tile">${icon(ic)}<b>${val}</b><small>${label}</small></div>`;
const secH = (t, right = '') => `<div class="sec-h"><h2>${t}</h2>${right}</div>`;
const notFound = () => ({ tab: 'home', html: appbar({ title: 'غير موجود' }) + `<main class="body">${empty('info', 'هذا العنصر غير موجود', 'ربما حُذف.', '<a class="btn primary" href="#/home">الرئيسية</a>')}</main>` });
const noPriceBanner = () => {
  const now = ymNow();
  if (S.generators().some((g) => S.priceFor(now, g.id) > 0)) return '';
  return SY.isManager()
    ? `<button class="banner warn" data-act="go" data-to="/prices">${icon('alert')}<span>تسعيرة ${esc(ymLabel(now))} غير محددة، فلن تُحسب المبالغ. اضغط لتحديدها.</span></button>`
    : `<div class="banner warn">${icon('alert')}<span>تسعيرة هذا الشهر لم يحددها المدير بعد.</span></div>`;
};

/* ───────── الرئيسية ───────── */
function onboarding() {
  return `
<div class="welcome">
  <div class="w-logo">${icon('bolt')}</div>
  <h1>حسابات المولدة</h1>
  <p>سجّل المشتركين والأمبيرات والأشهر والديون في مكان واحد، بدل الدفتر الورقي.</p>
  <form class="card w-form" data-form="onboard">
    <label class="field"><span>اسم المولدة</span><input name="name" value="المولدة 1" required autocomplete="off"></label>
    <label class="field"><span>سعر الأمبير (شهريًا)</span><input name="price" data-money inputmode="decimal" placeholder="مثال: 7000" autocomplete="off"></label>
    <label class="field"><span>اسمك (يظهر في سجل النشاط)</span><input name="user" placeholder="اختياري" autocomplete="off"></label>
    <button class="btn primary block lg" type="submit">ابدأ الاستخدام</button>
  </form>
  <button class="btn ghost block" data-act="seed-demo">تجربة ببيانات تجريبية</button>
</div>`;
}

const genCard = (g, ym) => {
  const s = S.stats(S.subsOfGen(g.id), ym);
  const pct = s.expected ? s.collected / s.expected : 0;
  return `<a class="card gen" href="#/gen/${g.id}">
    <div class="gen-ic">${icon('gen')}</div>
    <div class="grow">
      <b>${esc(g.name)}</b>
      <small>${s.count} مشترك · ${fmtNum(s.amps)}${g.capacity > 0 ? ' / ' + fmtNum(g.capacity) : ''} أمبير${g.capacity > 0 && s.amps > g.capacity ? ' ⚠' : ''}</small>
      ${bar(pct, pct >= 1 ? 'ok' : '')}
      <div class="gen-foot"><span>محصّل ${Math.round(pct * 100)}%</span><span class="${s.debt ? 'bad' : 'ok'}">${s.debt ? 'ديون ' + moneyShort(s.debt) : 'لا ديون'}</span></div>
    </div>${icon('next', 'chev')}</a>`;
};

export function home() {
  const gens = S.generators();
  if (!gens.length) return { tab: 'home', html: onboarding(), bare: true };
  const ym = ui.ym;
  const st = S.stats(S.allSubs(), ym);
  const pct = st.expected ? st.collected / st.expected : 0;
  const dsc = S.discountReport(ym);
  const hero = `
  <div class="hero">
    <div class="ymsw">
      <button data-act="ym" data-d="-1" aria-label="الشهر السابق">${icon('back')}</button>
      <span>${ymLabel(ym)}</span>
      <button data-act="ym" data-d="1" aria-label="الشهر التالي">${icon('next')}</button>
    </div>
    <div class="hero-main">
      ${ring(pct, 92)}
      <div class="hm-t"><small>المحصّل في الشهر</small><strong>${money(st.collected)}</strong><small>من أصل ${money(st.expected)}</small></div>
    </div>
    <div class="tiles">${tile('users', 'مشترك', st.count)}${tile('bolt', 'أمبير', fmtNum(st.amps))}${tile('wallet', 'ديون', moneyShort(st.debt))}</div>
  </div>`;
  const log = S.raw().log.slice(0, 5);
  const html = appbar({ title: 'حسابات المولدة', back: false, actions: abBtn('search', 'search', 'بحث') + bellBtn(), extra: hero }) + `
  <main class="body">
    ${noPriceBanner()}
    ${secH('المولدات', `<button class="link" data-act="add-gen">${icon('plus')}مولدة جديدة</button>`)}
    ${gens.map((g) => genCard(g, ym)).join('')}
    ${secH('إجراءات سريعة')}
    <div class="quick">
      <button class="q" data-act="add-sub">${icon('plus')}<span>مشترك جديد</span></button>
      <button class="q" data-act="pay-pick">${icon('check')}<span>تسجيل دفعة</span></button>
      <button class="q" data-act="add-note">${icon('note')}<span>ملاحظة</span></button>
      <button class="q" data-act="go" data-to="/books">${icon('wallet')}<span>حساباتي</span></button>
      <button class="q q-disc" data-act="disc-open">${icon('tag')}<div class="grow"><small>إجمالي الخصومات</small><b>${money(dsc.total)}</b></div><div class="dc-m"><small>${esc(ymLabel(ym))}</small><b>${money(dsc.month)}</b></div></button>
    </div>
    ${log.length ? secH('آخر النشاط', `<a class="link" href="#/log">الكل</a>`) + `<div class="card list">${log.map((l) => `<div class="li tap" data-act="log-open" data-id="${l.id}"><span class="dot"></span><div class="grow"><b>${esc(l.text)}</b><small>${S.byName(l) ? `<span class="who-b">${esc(S.byName(l))}</span> · ` : ''}${timeAgo(l.at)}</small></div>${icon('next', 'chev')}</div>`).join('')}</div>` : ''}
  </main>`;
  return { tab: 'home', html };
}

// «مسدد»: العدد ثم النسبة بين قوسين، مثل 45 (83%)
const paidTxt = (st) => `<span dir="ltr">${st.paidCount} (${st.dueCount ? Math.round((st.paidCount / st.dueCount) * 100) : 0}%)</span>`;
/* ───────── المولدة ───────── */
export function generator({ id }) {
  const g = S.ix().gen.get(id);
  if (!g) return notFound();
  const phases = S.phasesOf(id);
  const pid = phases.find((p) => p.id === ui.phase[id])?.id || phases[0]?.id;
  const ym = ymNow();
  const seg = `<div class="seg" style="grid-template-columns:repeat(${Math.min(Math.max(phases.length, 1), 4)},1fr)">${phases.map((p) => `<button class="seg-b ${p.id === pid ? 'on' : ''}" data-act="phase" data-gen="${id}" data-id="${p.id}">${esc(p.name)}<small>${S.subsOfPhase(p.id).length}</small></button>`).join('')}</div>`;
  const cabs = S.cabinetsOf(pid);
  const ps = S.stats(S.subsOfPhase(pid), ym);
  const price = S.priceOfGen(id);
  const gs = S.stats(S.subsOfGen(id), ym);
  const cap = g.capacity > 0 ? g.capacity : 0;
  const over = cap && gs.amps > cap;
  const inv = `<div class="card inv">
    <div class="card-hr"><h3 class="card-h">جرد المولدة</h3><b class="${over ? 'bad' : ''}">${fmtNum(gs.amps)}${cap ? ' / ' + fmtNum(cap) : ''} أمبير</b></div>
    ${cap ? bar(gs.amps / cap, over ? 'bad' : gs.amps / cap > 0.9 ? 'warn' : 'ok') : '<p class="muted sm">حدد سعة المولدة من «خيارات» لتظهر نسبة الحمل.</p>'}
    ${over ? `<div class="banner warn">${icon('alert')}<span>الحمل تجاوز السعة بمقدار ${fmtNum(gs.amps - cap)} أمبير.</span></div>` : cap ? `<p class="muted sm">المتاح ${fmtNum(cap - gs.amps)} أمبير.</p>` : ''}
    <table class="inv-t"><thead><tr><th>الفيز</th><th>مشترك</th><th>أمبير</th><th>مسدد</th></tr></thead><tbody>
      ${phases.map((p) => { const st = S.stats(S.subsOfPhase(p.id), ym); return `<tr><td>${esc(p.name)}</td><td>${st.count}</td><td>${fmtNum(st.amps)}</td><td>${paidTxt(st)}</td></tr>`; }).join('')}
      <tr class="tot"><td>الكل</td><td>${gs.count}</td><td>${fmtNum(gs.amps)}</td><td>${paidTxt(gs)}</td></tr>
    </tbody></table></div>`;
  const html = appbar({
    title: g.name, sub: price > 0 ? `سعر الأمبير ${money(price)}` : 'سعر الأمبير غير محدد',
    actions: abBtn('gen-menu', 'more', 'خيارات', `data-id="${id}"`), extra: seg,
  }) + `
  <main class="body">
    ${inv}
    <div class="stats3">
      <div><b>${ps.count}</b><small>مشترك</small></div>
      <div><b>${fmtNum(ps.amps)}</b><small>أمبير</small></div>
      <div><b>${paidTxt(ps)}</b><small>مسدد هذا الشهر</small></div>
    </div>
    ${secH('الكابينات', `<button class="link" data-act="add-sub" data-cab="loose:${pid}">${icon('plus')}مشترك بدون كابينة</button><button class="link" data-act="add-cab" data-id="${pid}">${icon('plus')}كابينة</button>`)}
    ${cabs.length ? cabs.map((c) => cabCard(c, ym)).join('') : empty('box', 'لا توجد كابينات بعد', `أضف أول كابينة تحت ${phases.find((p) => p.id === pid)?.name || 'الفيز'}.`, `<button class="btn primary" data-act="add-cab" data-id="${pid}">${icon('plus')}إضافة كابينة</button>`)}
  </main>`;
  return { tab: 'home', html };
}
const cabCard = (c, ym) => {
  const s = S.stats(S.subsOfCab(c.id), ym);
  const pct = s.dueCount ? s.paidCount / s.dueCount : 0;
  return `<a class="card cab" href="#/cab/${c.id}">
    <div class="cab-ic">${icon('box')}</div>
    <div class="grow"><b>${esc(c.name)}</b><small>${s.count} مشترك · ${fmtNum(s.amps)} أمبير</small>${bar(pct, pct >= 1 ? 'ok' : '')}</div>
    <div class="cab-side">${s.debt ? `<span class="bad">${moneyShort(s.debt)}</span><small>ديون</small>` : `<span class="ok">${icon('check')}</span><small>${s.count ? 'مسدد' : 'فارغة'}</small>`}</div>
  </a>`;
};

/* ───────── الكابينة ───────── */
const matchQ = (sub, conn, q) => {
  if (!q) return true;
  const n = normDigits(q).trim();
  return sub.name.includes(q.trim()) || (/^\d+$/.test(n) && String(conn.no) === n);
};
const passFilter = (sub, f) => f === 'all' || (f === 'paused' ? S.hasAnyPause(sub) : f === 'nosub' ? S.hasNonsub(sub) : f === 'xfer' ? S.hasTransfer(sub) : f === 'partial' ? S.hasPartial(sub) : f === 'free' || f === 'none' ? sub.ampMode === f : S.statusOf(sub).k === f);

export function connCard(conn, subs) {
  const st = conn.state && conn.state !== 'ok' ? `<span class="chip warn sm">${CONN_STATES[conn.state]}</span>` : '';
  return `<div class="conn">
    <div class="conn-head">
      <div class="no"><small>جوزة</small>${conn.no}</div>
      <div class="grow"><b>${subs.length > 1 ? `${subs.length} مشتركين على الجوزة` : 'جوزة مستقلة'}</b>${st}</div>
      <button class="mini" data-act="add-partner" data-conn="${conn.id}">${icon('plus')}شريك</button>
      <button class="mini sq" data-act="conn-menu" data-id="${conn.id}" aria-label="خيارات">${icon('more')}</button>
    </div>
    ${subs.map((s) => subRow(s, true)).join('')}
  </div>`;
}
export function subRow(s, quick = false, path = false) {
  const st = S.statusOf(s);
  const due = S.dueOf(s);
  const pay = quick && st.k !== 'off' && st.k !== 'free'
    ? (st.k === 'paid' ? `<span class="pay-done" aria-label="مسدد">${icon('check')}</span>` : `<button class="pay-btn" data-act="quick-pay" data-id="${s.id}" aria-label="تسديد">${icon('check')}</button>`)
    : '';
  const tone = S.subTone(s); const owe = S.debtOf(s).total; // إجمالي المتبقي على المشترك يظهر مقابل اسمه
  return `<div class="srow ${tone ? 'tn-' + tone : ''}" data-act="open-sub" data-id="${s.id}">
    ${subscriberAvatar(s)}
    <div class="grow"><b>${esc(s.name)}</b><small>${path ? esc(S.pathText(s)) + ' · ' : ''}${esc(S.ampLabel(s))}${s.ampType && !s.ampMode ? ' ' + esc(s.ampType) : ''}${due ? ' · ' + money(due) : ''}</small></div>
    <div class="rt">${owe > 0 ? `<b class="owe">${fmtNum(owe)}</b>` : ''}${chip(st.k, tone === 'blue' ? 'ناقص' : st.text)}</div>${pay}
  </div>`;
}
export function cabinetList(cabId) {
  const q = ui.q; const f = ui.filter;
  const rows = S.connsOf(cabId).map((c) => ({ c, subs: S.subsOfConn(c.id) })).filter(({ c, subs }) => subs.some((s) => matchQ(s, c, q) && passFilter(s, f)));
  if (!rows.length) {
    const none = !S.subsOfCab(cabId).length;
    return empty(none ? 'users' : 'search', none ? 'لا يوجد مشتركون' : 'لا نتائج', none ? 'أضف أول مشترك في هذه الكابينة.' : 'جرّب كلمة أخرى أو غيّر التصفية.', none ? `<button class="btn primary" data-act="add-sub" data-cab="${cabId}">${icon('plus')}إضافة مشترك</button>` : '');
  }
  return rows.map(({ c, subs }) => connCard(c, subs)).join('');
}
export const FILTERS = [['all', 'الكل'], ['due', 'مستحق'], ['debt', 'متأخر'], ['paid', 'مسدد'], ['free', 'أمبيرية مجانية'], ['none', 'بدون أمبيرية'], ['partial', 'ناقص'], ['paused', 'إيقاف'], ['nosub', 'غير مشترك'], ['xfer', 'دين محوّل']];
export const filterChips = (cur) => `<div class="chips">${FILTERS.map(([k, t]) => `<button class="fc ${cur === k ? 'on' : ''}" data-act="filter" data-k="${k}">${t}</button>`).join('')}</div>`;

export function cabinet({ id }) {
  const cab = S.ix().cab.get(id);
  if (!cab) return notFound();
  const phase = S.ix().phase.get(cab.phaseId); const gen = S.ix().gen.get(phase.generatorId);
  const subs = S.subsOfCab(id); const st = S.stats(subs);
  const extra = `<div class="stats4">
    <div><b>${st.count}</b><small>مشترك</small></div><div><b>${fmtNum(st.amps)}</b><small>أمبير</small></div>
    <div><b>${st.paidCount}/${st.dueCount}</b><small>مسدد</small></div><div class="${st.debt ? 'bad' : ''}"><b>${moneyShort(st.debt)}</b><small>ديون</small></div></div>`;
  const html = appbar({ title: cab.name, sub: `${gen.name} › ${phase.name}`, actions: abBtn('cab-menu', 'more', 'خيارات', `data-id="${id}"`), extra }) + `
  <div class="toolbar">
    <label class="search">${icon('search')}<input id="q" type="search" placeholder="ابحث بالاسم أو رقم الجوزة" value="${esc(ui.q)}" autocomplete="off"></label>
    ${filterChips(ui.filter)}
  </div>
  <main class="body" id="list" data-cab="${id}">${cabinetList(id)}</main>
  <button class="fab" data-act="add-sub" data-cab="${id}">${icon('plus')}<span>مشترك</span></button>`;
  return { tab: 'home', html, live: 'cab' };
}

export const dt = (ts) => {
  const d = new Date(ts); const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
export const receiptRow = (r) => {
  const cancel = r.kind === 'cancel';
  const months = (r.items || []).map((i) => ymLabel(i.ym)).join('، ');
  return `<div class="li ${r.voided ? 'voided' : ''}"><span class="dot ${cancel ? 'bad' : 'ok'}"></span><div class="grow"><b>${cancel ? 'إلغاء تسديد' : 'استلام'} · ${esc(months)}${r.voided ? ' <span class="chip off sm">ملغى</span>' : ''}</b><small>${esc(S.byName(r) || 'غير معروف')} · ${dt(r.at)}</small></div><b class="${cancel ? 'bad' : ''}">${money(r.amount)}</b><button class="mini sq" data-act="print-receipt" data-id="${r.id}" aria-label="طباعة الوصل">${icon('printer')}</button>${!cancel && !r.voided ? `<button class="mini sq" data-act="void-receipt" data-id="${r.id}" aria-label="إلغاء الوصل">${icon('x')}</button>` : ''}</div>`;
};


// شبكة أشهر السنة (تُستعمل في شاشة المشترك ونافذة الإيقاف بنفس الشكل تمامًا)
export const monthTiles = (s, year, attrs, sel = '') => {
  const id = s.id; const now = ymNow();
  return Array.from({ length: 12 }, (_, i) => {
    const ym = `${year}-${String(i + 1).padStart(2, '0')}`;
    const k = S.monthState(s, ym);
    const r = k === 'paid' || k === 'partial' ? S.rec(id, ym) : null;
    const any = !r ? S.recAny(id, ym) : null;
    const cx = any && any.deleted && any.cx ? any.cx : null; // شهر أُلغي تسديده: من ألغاه ومتى
    const who = r ? { by: S.byName(r), at: r.at } : cx;
    const pz = k === 'paused' || (k !== 'partial' && k !== 'nosub' && k !== 'xfer' && S.hasPause(s, ym));
    return `<button type="button" class="mt ${k} tn-${S.monthTone(s, ym)} ${ym === now ? 'cur' : ''} ${pz ? 'has-pz' : ''} ${k === 'partial' ? 'hg' : ''} ${sel === ym ? 'pz-sel' : ''}" ${attrs(ym, k)}>
      <b>${i + 1}</b><small>${k === 'paused' ? 'إيقاف' : k === 'nosub' ? 'غير مشترك' : k === 'xfer' ? 'محوّل' : 'شهر'}</small>${who ? `<em class="by ${cx ? 'cx' : ''}">${cx ? '✕ ' : ''}${esc(firstName(who.by) || '—')}</em>${stampLines(who.at)}` : ''}${k === 'paid' ? icon('check', 'mt-ic') : k === 'partial' ? '<i class="mt-half"></i>' : ''}</button>`;
  }).join('');
};

/* ───────── المشترك ───────── */
export function subscriber({ id }) {
  const s = S.ix().sub.get(id);
  if (!s) return notFound();
  const { conn, cab, phase, gen } = S.pathOf(s);
  const d = S.debtOf(s); const due = S.dueOf(s); const st = S.statusOf(s);
  const now = ymNow(); const year = ui.year;
  const tiles = monthTiles(s, year, (ym, k) => `data-act="tile" data-id="${id}" data-ym="${ym}" data-k="${k}" data-silent="1" ${s.active === false ? 'disabled' : ''}`);
  const debts = (S.ix().debtsBySub.get(id) || []).slice().sort((a, b) => b.at - a.at);
  const notes = S.live('notes').filter((n) => !n.special && (n.subId === id || (n.connId && n.connId === s.connectionId))).sort((a, b) => b.createdAt - a.createdAt);
  const rcs = S.receiptsOf(id).slice(0, 12);
  const acts = S.logOf(id).slice(0, 10);
  const partners = S.subsOfConn(s.connectionId).filter((x) => x.id !== id);
  const extra = `<div class="sub-hero">
    <button class="photo-open" data-act="edit-sub" data-id="${id}" aria-label="تعديل صورة المشترك">${subscriberAvatar(s)}</button>
    <div class="pill"><small>جوزة</small><b>${conn?.no ?? '—'}</b></div>
    <div class="pill"><small>الأمبيرات</small><b>${s.ampMode ? esc(S.ampLabel(s)) : fmtNum(s.amps) + (s.ampType ? ' · ' + esc(s.ampType) : '')}</b></div>
    <div class="pill"><small>الحالة</small><b>${esc(st.text)}</b></div>

  </div>`;
  const html = appbar({ title: s.name, sub: S.pathText(s), actions: abBtn('edit-sub', 'edit', 'تعديل', `data-id="${id}"`) + abBtn('sub-menu', 'more', 'خيارات', `data-id="${id}"`), extra }) + `
  <main class="body cols">
    ${s.phone ? `<button class="chip" data-act="phone-edit" data-id="${id}">${icon('phone')} <bdi dir="ltr">${esc(s.phone)}</bdi></button>` : ''}
    ${d.noPrice.length ? `<div class="banner warn">${icon('alert')}<span>${d.noPrice.length} ${d.noPrice.length > 2 ? 'أشهر' : 'شهر'} غير مسددة بلا تسعيرة محددة (لا تُحسب ولا تُسدَّد): ${d.noPrice.slice(0, 6).map((m) => ymParse(m).m).join('، ')}${d.noPrice.length > 6 ? '…' : ''}. ${SY.isManager() ? 'حدّدها من «المزيد ← التسعيرات».' : 'راجع المدير.'}</span></div>` : ''}
    ${s.active === false ? `<div class="banner info">${icon('info')}<span>هذا المشترك موقوف، ولا تُحسب عليه أشهر.</span></div>` : S.pausedNow(s) ? `<div class="banner info">${icon('info')}<span>الجوزة موقوفة مؤقتًا${(() => { const p = S.pausesOf(s).find((x) => x.from <= S.todayISO() && (!x.to || S.todayISO() < x.to)); return p ? ` منذ ${p.from.replace(/-/g, '/')}${p.to ? ' حتى ' + p.to.replace(/-/g, '/') : ''}` : ''; })()}، ولا يُحتسب عليها اشتراك.</span></div>` : ''}
    <div class="card sum">
      ${d.credit ? `<div class="cr grow2"><small>يطلبنا (له علينا)</small><b>${money(d.credit)}</b></div>` : ''}
      <div><small>الاشتراك الشهري</small><b>${due ? money(due) : '—'}</b></div>
      <div class="${d.total ? 'bad' : 'ok'}"><small>إجمالي المتبقي</small><b>${money(d.total)}</b></div>
      ${d.total ? `<div class="sum-sub grow2">${d.months.length ? `${d.months.length} أشهر غير مسددة = ${money(d.monthsAmount)}` : ''}${d.months.length && d.manual ? ' · ' : ''}${d.manual ? `دين مسجّل ${money(d.manual)}` : ''}${(() => { const xin = debts.filter((x) => x.xid && x.kind === 'debt').reduce((t, x) => t + x.amount, 0); return xin ? ` · منه محوّل من غيره ${money(xin)}` : ''; })()}</div>` : ''}
      <div class="btn-row grow2" style="margin-top:4px"><button class="btn primary lg" data-act="pay" data-id="${id}" ${s.active === false || s.ampMode ? 'disabled' : ''}>${icon('check')}تسجيل دفعة</button><button class="btn soft lg" data-act="print-sub" data-id="${id}" data-silent="1">${icon('printer')}طباعة الوصل</button></div>
    </div>
    <div class="card">
      <div class="yr"><button data-act="year" data-d="-1" aria-label="السنة السابقة">${icon('back')}</button><b>${year}</b><button data-act="year" data-d="1" aria-label="السنة التالية">${icon('next')}</button></div>
      <div class="mgrid">${tiles}</div>
      <div class="legend"><span><i class="lg c-green"></i>مسدد</span><span><i class="lg c-red"></i>مستحق شهر</span><span><i class="lg c-yellow"></i>أكثر من شهر</span><span><i class="lg half-g"></i>ناقص</span><span><i class="lg c-blue"></i>محوّل</span><span><i class="lg future"></i>قادم</span><span><i class="lg half-b"></i>إيقاف</span><span><i class="lg full-b"></i>غير مشترك</span></div>
      <p class="hint hold-hint">${icon('clock')}<span><b>اضغط مطولًا</b> (ثانيتين) على الشهر لتسديده أو إلغاء تسديده، ويظهر تحته اسم المنفّذ وتاريخه. النقر السريع على شهر غير مسدد يفتح نافذة الدفع (للمبلغ الناقص).</span></p>
    </div>
    ${partners.length ? `<div class="card"><h3 class="card-h">شركاء على نفس الجوزة</h3>${partners.map((p) => subRow(p)).join('')}</div>` : ''}
    <div class="card">
      <div class="card-hr"><h3 class="card-h">الديون والطلبات</h3><b class="${d.manual ? 'bad' : d.credit ? 'blue' : 'ok'}">${d.credit ? 'له علينا ' + money(d.credit) : money(d.manual)}</b></div>
      ${debts.length ? debts.slice(0, 6).map((x) => `<div class="li"><span class="dot ${DEBT_TONE[x.kind] || 'ok'}"></span><div class="grow"><b>${DEBT_LABEL[x.kind] || 'دين'} ${money(x.amount)}</b><small>${x.xid ? '<span class="chip xf sm">محوّل</span> ' : ''}${esc(x.note || '')} ${timeAgo(x.at)}${S.byName(x) ? ' · ' + esc(S.byName(x)) : ''}</small></div>${x.xid ? `<button class="mini xcancel" data-act="xfer-cancel" data-xid="${x.xid}" aria-label="إلغاء التحويل">${icon('undo')}إلغاء التحويل</button>` : `<button class="mini sq" data-act="print-debt" data-id="${x.id}" aria-label="طباعة وصل">${icon('printer')}</button><button class="mini sq" data-act="debt-edit" data-id="${x.id}" aria-label="تصحيح">${icon('edit')}</button><button class="mini sq" data-act="debt-del" data-id="${x.id}" aria-label="حذف">${icon('trash')}</button>`}</div>`).join('') : '<p class="muted sm">لا توجد ديون أو طلبات مسجّلة.</p>'}
      <div class="btn-row"><button class="btn soft grow" data-act="add-debt" data-id="${id}">${icon('plus')}مطلوب</button>${d.manual ? `<button class="btn soft grow" data-act="pay-debt" data-id="${id}">${icon('check')}تسديد دين</button>` : ''}</div>
      <div class="btn-row"><button class="btn soft grow" data-act="add-credit" data-id="${id}">${icon('plus')}يطلب</button>${d.credit ? `<button class="btn soft grow" data-act="pay-credit" data-id="${id}">${icon('check')}سدّدنا له</button>` : ''}</div>
      <div class="btn-row"><button class="btn soft grow" data-act="debt-transfer" data-id="${id}">${icon('next')}تحويل دين</button></div>
    </div>
    <div class="card">
      <div class="card-hr"><h3 class="card-h">الملاحظات</h3><button class="link" data-act="add-note" data-id="${id}">${icon('plus')}ملاحظة</button></div>
      ${notes.length ? notes.map(noteRow).join('') : '<p class="muted sm">لا توجد ملاحظات.</p>'}
    </div>
    ${rcs.length ? `<div class="card"><h3 class="card-h">سجل الاستلام</h3>${rcs.map(receiptRow).join('')}</div>` : ''}
    ${acts.length ? `<div class="card"><h3 class="card-h">سجل حركات المشترك</h3>${acts.map((l) => `<div class="li"><span class="dot"></span><div class="grow"><b>${esc(l.text)}</b><small>${S.byName(l) ? `<span class="who-b">${esc(S.byName(l))}</span> · ` : ''}${timeAgo(l.at)}</small></div></div>`).join('')}</div>` : ''}
  </main>`;
  return { tab: 'home', html };
}


/* ───────── الحسابات: واردات وصادرات وقوائم الجهات ───────── */
const ymSwitch = (ym) => `<div class="ymsw"><button data-act="ym" data-d="-1" aria-label="الشهر السابق">${icon('back')}</button><span>${esc(ymLabel(ym))}</span><button data-act="ym" data-d="1" aria-label="الشهر التالي">${icon('next')}</button></div>`;
const ledgerRow = (e) => {
  const party = e.partyId ? S.live('parties').find((p) => p.id === e.partyId) : null;
  const tone = e.kind === 'in' ? 'ok' : e.kind === 'out' ? 'bad' : 'warn';
  const lab = { in: 'وارد', out: 'مصروف', owe: 'مطلوب', term: 'مصروف بتاريخ' }[e.kind];
  return `<div class="li"><span class="dot ${tone}"></span><div class="grow"><b>${esc(e.cat || party?.name || lab)}${e.cat && party ? ' · ' + esc(party.name) : ''}</b><small>${lab}${e.note ? ' · ' + esc(e.note) : ''} · ${esc(e.by || '')} · ${dt(e.at)}</small></div><b class="${tone === 'ok' ? 'ok' : tone === 'bad' ? 'bad' : ''}">${money(e.amount)}</b><button class="mini sq" data-act="ledger-del" data-id="${e.id}" aria-label="حذف">${icon('trash')}</button></div>`;
};
const fmtDate = (iso) => { const [y, m, d] = String(iso || '').split('-'); return y ? `${+d}/${+m}/${y}` : ''; };
export function books() {
  const ym = ui.ym; const r = S.monthReport(ym);
  const html = appbar({ title: 'حساباتي', sub: 'الواردات والمصروفات', back: true, extra: ymSwitch(ym) }) + `
  <main class="body">
    <div class="card books-sum">
      <div class="net ${r.net < 0 ? 'bad' : 'ok'}"><small>الصافي</small><b>${money(r.net)}</b></div>
      <div class="bs-g g3"><div><small>الواردات</small><b class="ok">${moneyShort(r.income)}</b></div><div><small>المصروفات</small><b class="bad">${moneyShort(r.out)}</b></div><div><small>الديون</small><b class="dim">${moneyShort(S.stats(S.allSubs()).debt)}</b></div></div>
      <p class="hint" style="margin:0 0 8px">الصافي = الواردات − المصروفات. الديون للاطلاع فقط ولا تدخل في الصافي.</p>
      <div class="bs-rows"><div><span>اشتراكات محصّلة</span><b>${money(r.subsIncome)}</b></div><div><span>واردات أخرى</span><b>${money(r.otherIn)}</b></div></div>
    </div>
    <div class="card list">
      <a class="set" href="#/incomes">${icon('down', 'set-ic')}<div class="grow"><b>الواردات</b><small>واردات المشرفين · واردات خارجية · ${money(r.income)} هذا الشهر</small></div>${icon('next', 'chev')}</a>
      <a class="set" href="#/expenses">${icon('up', 'set-ic')}<div class="grow"><b>المصروفات</b><small>نقدًا · دَينًا بدون مدة · دَينًا بتحديد مدة · ${money(r.out)} هذا الشهر</small></div>${icon('next', 'chev')}</a>
    </div>
  </main>`;
  return { tab: 'more', html };
}
const cashEntries = (ym) => S.live('ledger').filter((e) => e.kind === 'out' && !e.partyId && !e.termId && (!ym || new Date(e.at).toISOString().slice(0, 7) === ym)).sort((a, b) => b.at - a.at);
const cashOut = (ym) => cashEntries(ym).reduce((t, e) => t + e.amount, 0);
const plusBtn = (kind, label) => `<button class="btn primary block" data-act="ledger-add" data-kind="${kind}">${icon('plus')}${label}</button>`;

/* ── الواردات: واردات المشرفين (تلقائية من الإيصالات) + واردات خارجية ── */
export function incomes({ id } = {}) {
  const ym = ui.ym; const r = S.monthReport(ym);
  if (id === 'staff') {
    const rows = S.staffIncome(ym);
    const html = appbar({ title: 'واردات المشرفين', sub: 'ما استلمه كل واحد من الاشتراكات', extra: ymSwitch(ym) }) + `
    <main class="body">
      <div class="card books-sum"><div class="net ok"><small>اشتراكات ${esc(ymLabel(ym))}</small><b>${money(r.subsIncome)}</b></div></div>
      ${rows.length ? `<div class="card list">${rows.map((u) => `<button type="button" class="set" data-act="staff-open" data-name="${esc(u.name)}">${avatar(u.name)}<div class="grow"><b>${esc(u.name)}</b><small>${fmtNum(u.n)} إيصال هذا الشهر · الإجمالي ${money(u.total)}</small></div><b class="${u.month < 0 ? 'bad' : 'ok'}">${money(u.month)}</b></button>`).join('')}</div>` : '<p class="muted sm">لا توجد إيصالات بعد.</p>'}
      <p class="hint">يُضاف تلقائيًا إلى كل مشرف (والمدير) أي اشتراك يستلمه، وتُطرح منه الإلغاءات.</p>
    </main>`;
    return { tab: 'more', html };
  }
  if (id === 'ext') {
    const list = S.live('ledger').filter((e) => e.kind === 'in' && new Date(e.at).toISOString().slice(0, 7) === ym).sort((a, b) => b.at - a.at);
    const html = appbar({ title: 'واردات خارجية', sub: 'من أي مكان', extra: ymSwitch(ym) }) + `
    <main class="body">
      <div class="card books-sum"><div class="net ok"><small>واردات خارجية ${esc(ymLabel(ym))}</small><b>${money(r.otherIn)}</b></div>
        <div class="btn-row">${plusBtn('in', 'إضافة وارد خارجي')}</div></div>
      ${list.length ? `<div class="card list">${list.map(ledgerRow).join('')}</div>` : '<p class="muted sm">لا توجد واردات خارجية في هذا الشهر.</p>'}
    </main>`;
    return { tab: 'more', html };
  }
  const html = appbar({ title: 'الواردات', sub: ymLabel(ym), extra: ymSwitch(ym) }) + `
  <main class="body">
    <div class="card books-sum"><div class="net ok"><small>إجمالي الواردات</small><b>${money(r.income)}</b></div></div>
    <div class="card list">
      <a class="set" href="#/incomes/staff">${icon('users', 'set-ic')}<div class="grow"><b>واردات المشرفين</b><small>ما استلمه كل مشرف (والمدير) · ${money(r.subsIncome)}</small></div>${icon('next', 'chev')}</a>
      <a class="set" href="#/incomes/ext">${icon('down', 'set-ic')}<div class="grow"><b>واردات خارجية</b><small>اسم الوارد والمبلغ · ${money(r.otherIn)}</small></div>${icon('next', 'chev')}</a>
    </div>
  </main>`;
  return { tab: 'more', html };
}

/* ── المصروفات: نقدًا · دَينًا بدون مدة (قوائم الجهات) · دَينًا بتحديد مدة ── */
const termRow = (e) => {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = e.due ? Math.round((new Date(`${e.due}T00:00:00`) - today) / 86400000) : 0;
  const st = e.paid ? { c: 'ok', t: 'مسدد' } : days < 0 ? { c: 'bad', t: `متأخر ${fmtNum(-days)} يوم` } : days === 0 ? { c: 'warn', t: 'يستحق اليوم' } : { c: days <= 7 ? 'warn' : 'info', t: `بعد ${fmtNum(days)} ${days > 10 ? 'يومًا' : 'أيام'}` };
  return `<div class="li"><span class="dot ${st.c === 'info' ? '' : st.c}"></span><div class="grow"><b>${esc(e.cat || 'مصروف')}</b><small>${icon('calendar')} ${esc(fmtDate(e.due))} · <span class="chip ${st.c === 'info' ? 'due' : st.c} sm">${st.t}</span>${e.paid && e.paidAt ? ' · سُدِّد ' + esc(dt(e.paidAt)) : ''}</small></div><b class="${e.paid ? 'ok' : 'bad'}">${money(e.amount)}</b>${e.paid ? `<button class="mini sq" data-act="term-unpay" data-id="${e.id}" aria-label="إلغاء التسديد">${icon('undo')}</button>` : `<button class="mini sq" data-act="term-pay" data-id="${e.id}" aria-label="تسديد">${icon('check')}</button>`}<button class="mini sq" data-act="term-del" data-id="${e.id}" aria-label="حذف">${icon('trash')}</button></div>`;
};
export function expenses({ id } = {}) {
  const ym = ui.ym; const r = S.monthReport(ym);
  if (id === 'cash') return cashParty();
  if (id === 'credit') {
    const parties = S.parties(); const owed = parties.reduce((t, p) => t + Math.max(0, S.partyBalance(p.id)), 0);
    const html = appbar({ title: 'مصروفات دَينًا بدون مدة', sub: 'قائمة لكل جهة (غاز، دهن، صناعة…)', actions: abBtn('party-add', 'plus', 'قائمة جديدة') }) + `
    <main class="body">
      <div class="card books-sum"><div class="net ${owed ? 'bad' : 'ok'}"><small>المطلوب منك</small><b>${money(owed)}</b></div>
        <div class="btn-row"><button class="btn primary block" data-act="party-add">${icon('plus')}إضافة قائمة</button></div></div>
      ${parties.length ? `<div class="card list">${parties.map((p) => { const b = S.partyBalance(p.id); return `<a class="set" href="#/party/${p.id}">${icon('wallet', 'set-ic')}<div class="grow"><b>${esc(p.name)}</b><small>${b > 0 ? 'مطلوب منك ' + money(b) : b < 0 ? 'دفعت زيادة ' + money(-b) : 'لا شيء مطلوب'}</small></div>${icon('next', 'chev')}</a>`; }).join('')}</div>` : '<p class="muted sm">لا توجد قوائم. أنشئ قائمة باسم الجهة، ثم سجّل بداخلها ما يطلبه منك وما سدّدته.</p>'}
    </main>`;
    return { tab: 'more', html };
  }
  if (id === 'dated') {
    const list = S.termList(); const due = list.filter((e) => !e.paid);
    const html = appbar({ title: 'مصروفات دَينًا بتحديد مدة', sub: 'مطلوبة في تاريخ محدد' }) + `
    <main class="body">
      <div class="card books-sum"><div class="net ${due.length ? 'bad' : 'ok'}"><small>مطلوب (${fmtNum(due.length)})</small><b>${money(due.reduce((t, e) => t + e.amount, 0))}</b></div>
        <div class="btn-row">${plusBtn('term', 'إضافة مصروف بتاريخ')}</div></div>
      ${list.length ? `<div class="card list">${list.map(termRow).join('')}</div>` : '<p class="muted sm">لا توجد مصروفات مؤجلة. أضف مصروفًا واختر تاريخ استحقاقه من التقويم.</p>'}
    </main>`;
    return { tab: 'more', html };
  }
  const parties = S.parties(); const owed = parties.reduce((t, p) => t + Math.max(0, S.partyBalance(p.id)), 0);
  const due = S.termList().filter((e) => !e.paid);
  const html = appbar({ title: 'المصروفات', sub: ymLabel(ym), extra: ymSwitch(ym) }) + `
  <main class="body">
    <div class="card books-sum"><div class="net bad"><small>مصروفات ${esc(ymLabel(ym))}</small><b>${money(r.out)}</b></div></div>
    <div class="card list">
      <a class="set" href="#/expenses/cash">${icon('wallet', 'set-ic')}<div class="grow"><b>المصروفات نقدًا</b><small>اسم المصروف والمبلغ · ${money(cashOut(ym))}</small></div>${icon('next', 'chev')}</a>
      <a class="set" href="#/expenses/credit">${icon('list', 'set-ic')}<div class="grow"><b>مصروفات دَينًا بدون مدة</b><small>${fmtNum(parties.length)} قائمة · مطلوب منك ${money(owed)}</small></div>${icon('next', 'chev')}</a>
      <a class="set" href="#/expenses/dated">${icon('calendar', 'set-ic')}<div class="grow"><b>مصروفات دَينًا بتحديد مدة</b><small>${fmtNum(due.length)} مستحق · ${money(due.reduce((t, e) => t + e.amount, 0))}</small></div>${icon('next', 'chev')}</a>
    </div>
  </main>`;
  return { tab: 'more', html };
}
function cashParty() {
  const ym = ui.ym; const list = cashEntries(ym);
  const html = appbar({ title: 'المصروفات نقدًا', sub: 'اسم المصروف والمبلغ', extra: ymSwitch(ym) }) + `
  <main class="body">
    <div class="card books-sum"><div class="net bad"><small>مصروفات ${esc(ymLabel(ym))}</small><b>${money(cashOut(ym))}</b></div>
      <div class="btn-row">${plusBtn('out', 'إضافة مصروف')}</div></div>
    ${list.length ? `<div class="card list">${list.map(ledgerRow).join('')}</div>` : '<p class="muted sm">لا توجد مصروفات نقدية في هذا الشهر.</p>'}
  </main>`;
  return { tab: 'more', html };
}
export function party({ id }) {
  if (id === 'cash') return cashParty();
  const p = S.live('parties').find((x) => x.id === id);
  if (!p) return notFound();
  const bal = S.partyBalance(id); const list = S.ledgerOf(id);
  const html = appbar({ title: p.name, sub: 'قائمة خاصة', actions: abBtn('party-del', 'trash', 'حذف القائمة', `data-id="${id}"`) }) + `
  <main class="body">
    <div class="card books-sum"><div class="net ${bal > 0 ? 'bad' : 'ok'}"><small>${bal >= 0 ? 'المطلوب منك' : 'دفعت زيادة'}</small><b>${money(Math.abs(bal))}</b></div>
      <div class="btn-row"><button class="btn soft" data-act="ledger-add" data-kind="owe" data-party="${id}">${icon('plus')}تسجيل مطلوب</button><button class="btn primary" data-act="ledger-add" data-kind="out" data-party="${id}">${icon('check')}تسديد</button></div></div>
    ${list.length ? `<div class="card list">${list.map(ledgerRow).join('')}</div>` : '<p class="muted sm">لا توجد حركات في هذه القائمة.</p>'}
  </main>`;
  return { tab: 'more', html };
}

/* ───────── الملاحظات ───────── */
const noteRow = (n) => {
  const t = NOTE_TYPES[n.type] || NOTE_TYPES.other;
  let where = '';
  if (n.subId) { const s = S.ix().sub.get(n.subId); if (s) where = `${s.name}`; }
  else if (n.connId) { const c = S.ix().conn.get(n.connId); if (c) where = `جوزة ${c.no} · ${S.ix().cab.get(c.cabinetId)?.name || ''}`; }
  return `<div class="note ${n.done ? 'done' : ''}">
    <span class="n-ic ${t.c}">${icon(t.ic)}</span>
    <div class="grow"><b>${esc(t.t)}</b><p>${esc(n.text)}</p><small>${where ? esc(where) + ' · ' : ''}${n.createdBy || n.by ? `<span class="who-b">${icon('user')}${esc(n.createdBy || n.by)}</span> · ` : ''}${timeAgo(n.createdAt)}${n.done && n.doneBy ? ` · أنهاها ${esc(n.doneBy)}` : ''}</small></div>
    <div class="n-act"><button class="mini sq" data-act="note-done" data-id="${n.id}" aria-label="${n.done ? 'إعادة فتح' : 'تم الحل'}">${icon(n.done ? 'undo' : 'check')}</button><button class="mini sq" data-act="note-del" data-id="${n.id}" aria-label="حذف">${icon('trash')}</button></div>
  </div>`;
};
// ملاحظة خاصة: تعلية (زيادة أمبيرات) أو توطية (تقليل) مع المقدار والتاريخ والمشترك
const specialRow = (n) => {
  const s = S.ix().sub.get(n.subId); const up = n.dir === 'up'; const diff = Math.abs((n.to || 0) - (n.from || 0));
  return `<div class="note">
    <span class="n-ic ${up ? 'warn' : 'info'}">${icon(up ? 'up' : 'down')}</span>
    <div class="grow"><b>${up ? 'تعلية' : 'توطية'} — ${esc(s ? s.name : 'مشترك محذوف')}</b>
      <p>من ${fmtNum(n.from)} إلى ${fmtNum(n.to)} أمبير (${up ? '+' : '−'}${fmtNum(diff)})${n.text ? ' · ' + esc(n.text) : ''}</p>
      <small>${n.auto ? 'تغيير نُفِّذ' : 'طلب مسجّل'} · ${n.createdBy || n.by ? `<span class="who-b">${icon('user')}${esc(n.createdBy || n.by)}</span> · ` : ''}${dt(n.createdAt)}</small></div>
    <div class="n-act"><button class="mini sq" data-act="note-del" data-id="${n.id}" aria-label="حذف">${icon('trash')}</button></div>
  </div>`;
};
export function notes() {
  const all = S.live('notes').sort((a, b) => b.createdAt - a.createdAt);
  const special = all.filter((n) => n.special); const norm = all.filter((n) => !n.special);
  const open = norm.filter((n) => !n.done); const done = norm.filter((n) => n.done);
  const tab = ui.notesTab;
  const list = tab === 'open' ? open : tab === 'done' ? done : special;
  const tabBtn = (k, t, c) => `<button class="seg-b ${tab === k ? 'on' : ''}" data-act="notes-tab" data-k="${k}">${t}<small>${c}</small></button>`;
  const body = tab === 'special'
    ? (list.length ? `<div class="card list">${list.map(specialRow).join('')}</div>` : empty('up', 'لا توجد ملاحظات خاصة', 'تُسجَّل هنا طلبات التعلية والتوطية (زيادة أو تقليل الأمبيرات)، وأي تغيير في أمبيرات مشترك يُحفظ هنا تلقائيًا.'))
    : (list.length ? `<div class="card list">${list.map(noteRow).join('')}</div>` : empty('note', tab === 'open' ? 'لا توجد ملاحظات مفتوحة' : 'لا توجد ملاحظات منتهية', 'سجّل الأعطال والمتابعات: واير مقطوع، جوزة طافية…'));
  const html = appbar({ title: 'الملاحظات', back: false, sub: `${open.length} مفتوحة` }) + `
  <div class="toolbar"><div class="seg light">${tabBtn('open', 'مفتوحة', open.length)}${tabBtn('done', 'منتهية', done.length)}${tabBtn('special', 'خاصة', special.length)}</div></div>
  <main class="body">${body}<div class="fab-gap"></div></main>
  ${tab === 'special' ? `<button class="fab" data-act="add-special">${icon('plus')}<span>ملاحظة خاصة</span></button>` : `<button class="fab" data-act="add-note">${icon('plus')}<span>ملاحظة</span></button>`}`;
  return { tab: 'notes', html };
}

/* ───────── جدول المشتركين ───────── */
export function tableView() {
  const year = ui.tyear; const canEdit = SY.can('subs') || SY.can('pay'); const edit = canEdit && ui.tblEdit;
  const html = appbar({ title: 'جدول المشتركين', sub: `${S.allSubs().length} مشترك · سنة ${year}`, actions: abBtn('tbl-search', 'search', 'بحث', ui.tsearch || ui.tq ? 'aria-pressed="true"' : '') + abBtn('add-sub', 'plus', 'مشترك جديد') }) + `
  ${ui.tsearch || ui.tq ? `<div class="toolbar tbl-search"><label class="search">${icon('search')}<input id="tq" type="search" placeholder="ابحث بالاسم أو رقم الجوزة" value="${esc(ui.tq)}" autocomplete="off"></label></div>` : ''}
  <div class="tbl-bar">
    <div class="tbl-row">
      <div class="yr tbl-yr"><button data-act="tbl-year" data-d="-1" aria-label="السنة السابقة">${icon('back')}</button><b>${year}</b><button data-act="tbl-year" data-d="1" aria-label="السنة التالية">${icon('next')}</button></div>
      <div class="tbl-zoom"><button data-act="tbl-zoom" data-f="0.8" aria-label="تصغير">−</button><button data-act="tbl-zoom" data-f="1.25" aria-label="تكبير">+</button><button data-act="tbl-fit" aria-label="ملاءمة">${icon('grid')}</button></div>
      ${canEdit ? `<button class="tbl-edit ${edit ? 'on' : ''}" data-act="tbl-edit">${icon(edit ? 'edit' : 'lock')}<span>${edit ? 'التعديل مفعّل' : 'تعديل الجدول'}</span></button>` : ''}
    </div>
    <div class="tbl-leg"><span><i class="lg c-green"></i>مسدد</span><span><i class="lg c-red"></i>مستحق شهر</span><span><i class="lg c-yellow"></i>أكثر من شهر</span><span><i class="lg half-g"></i>ناقص</span><span><i class="lg c-blue"></i>محوّل</span><span><i class="lg half-b"></i>إيقاف</span><span><i class="lg full-b"></i>غير مشترك</span>${edit ? '<span class="tbl-hint">اضغط للتعديل · مطولًا على الاسم لنقله</span>' : '<span class="tbl-hint">اسحب وكبّر بإصبعين</span>'}</div>
  </div>
  <div class="tbl-wrap" id="tbl"><canvas></canvas></div>`;
  return { tab: 'subs', html, live: 'table' };
}

/* ───────── المشتركون ───────── */
const genChips = () => {
  const gens = S.generators();
  if (gens.length < 2) return '';
  return `<div class="chips">${[['all', 'كل المولدات'], ...gens.map((g) => [g.id, g.name])].map(([k, t]) => `<button class="fc ${ui.gfilter === k ? 'on' : ''}" data-act="gfilter" data-k="${k}">${esc(t)}</button>`).join('')}</div>`;
};
export function subsList() {
  const q = ui.q.trim(); const n = normDigits(q);
  let list = S.allSubs();
  if (ui.gfilter !== 'all') list = list.filter((s) => S.pathOf(s).gen?.id === ui.gfilter);
  list = list.filter((s) => (!q || s.name.includes(q) || (/^\d+$/.test(n) && String(S.pathOf(s).conn?.no) === n)) && passFilter(s, ui.filter));
  list.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  const shown = list.slice(0, ui.limit);
  if (!list.length) return empty('search', 'لا نتائج', 'غيّر البحث أو التصفية.');
  return `<div class="card list">${shown.map((s) => subRow(s, false, true)).join('')}</div>${list.length > shown.length ? `<button class="btn ghost block" data-act="more-subs">عرض المزيد (${list.length - shown.length})</button>` : ''}`;
}
export function subs() {
  const html = appbar({ title: 'المشتركون', back: false, sub: `${S.allSubs().length} مشترك`, actions: abBtn('go', 'grid', 'جدول المشتركين', 'data-to="/table"') + abBtn('add-sub', 'plus', 'مشترك جديد') }) + `
  <div class="toolbar">
    <label class="search">${icon('search')}<input id="q" type="search" placeholder="ابحث بالاسم أو رقم الجوزة" value="${esc(ui.q)}" autocomplete="off"></label>
    ${genChips()}${filterChips(ui.filter)}
  </div>
  <main class="body" id="list">${subsList()}</main>`;
  return { tab: 'subs', html, live: 'subs' };
}

/* ───────── الديون ───────── */
export function debts() {
  let rows = S.allSubs().map((s) => ({ s, d: S.debtOf(s) })).filter((r) => r.d.total > 0);
  if (ui.gfilter !== 'all') rows = rows.filter((r) => S.pathOf(r.s).gen?.id === ui.gfilter);
  const DF = [
    ['top', 'الأعلى مبلغًا', () => true],
    ['late', 'الأكثر تأخرًا', () => true],
    ['many', 'أكثر من شهر', (r) => r.d.unpaidN > 1],
    ['one', 'شهر واحد', (r) => r.d.unpaidN === 1],
    ['part', 'ناقص', (r) => r.d.unpaidN === 0 && r.d.months.length > 0],
    ['man', 'دين مسجّل', (r) => r.d.manual > 0],
  ];
  const dchips = `<div class="chips">${DF.map(([k, t, f]) => `<button class="fc ${ui.dfilter === k ? 'on' : ''}" data-act="dfilter" data-k="${k}">${t}${k === 'top' || k === 'late' ? '' : ` <i class="cnt">${rows.filter(f).length}</i>`}</button>`).join('')}</div>`;
  const dsel = DF.find((x) => x[0] === ui.dfilter) || DF[0];
  rows = rows.filter(dsel[2]);
  if (dsel[0] === 'late') rows.sort((a, b) => (b.d.months.length - a.d.months.length) || (b.d.total - a.d.total));
  else rows.sort((a, b) => b.d.total - a.d.total);
  const tot = rows.reduce((t, r) => t + r.d.total, 0);
  const man = rows.reduce((t, r) => t + r.d.manual, 0);
  const mon = tot - man;
  const extra = `<div class="hero slim"><div class="hero-main"><div class="hm-t"><small>إجمالي المتبقي على المشتركين</small><strong>${money(tot)}</strong></div></div>
    <div class="tiles two"><div class="tile"><small>أشهر غير مسددة</small><b>${moneyShort(mon)}</b></div><div class="tile"><small>ديون مسجّلة</small><b>${moneyShort(man)}</b></div></div></div>`;
  const html = appbar({ title: 'الديون', back: false, sub: `${rows.length} مشترك عليهم متبقي`, actions: abBtn('add-debt', 'plus', 'مطلوب'), extra }) + `
  <div class="toolbar">${genChips() || ''}${dchips}</div>
  <main class="body">${rows.length ? `<div class="card list">${rows.slice(0, ui.limit).map(({ s, d }) => `<div class="srow" data-act="open-sub" data-id="${s.id}">${subscriberAvatar(s)}<div class="grow"><b>${esc(s.name)}</b><small>${esc(S.pathText(s))}${d.months.length ? ` · ${d.months.length} أشهر` : ''}${d.manual ? ' · دين مسجّل' : ''}</small></div><b class="bad">${money(d.total)}</b></div>`).join('')}</div>${rows.length > ui.limit ? `<button class="btn ghost block" data-act="more-subs">عرض المزيد (${rows.length - ui.limit})</button>` : ''}` : empty('shield', 'لا توجد ديون', 'كل المشتركين مسددون. أحسنت!')}</main>`;
  return { tab: 'debts', html };
}

/* ───────── المزيد والإعدادات ───────── */
const setRow = (ic, t, sub, act, extra = '') => `<button class="set" data-act="${act}" ${extra}>${icon(ic, 'set-ic')}<div class="grow"><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</div>${icon('next', 'chev')}</button>`;
export function loginView() {
  const html = `
<div class="login">
  <div class="lg-top">
    <div class="w-logo">${icon('bolt')}</div>
    <h1>حسابات المولدة</h1>
    <p>سجّل الدخول بالحساب الذي أنشأه لك المدير</p>
  </div>
  <form class="card lg-card" data-form="login">
    <label class="field"><span>اسم المستخدم</span><input name="username" dir="ltr" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required autofocus></label>
    <label class="field"><span>كلمة المرور</span><input name="password" type="password" dir="ltr" autocomplete="current-password" required></label>
    <button class="btn primary block lg" type="submit">دخول</button>
  </form>
  <button class="mgr-link" data-act="setup-open" data-silent="1">${icon('shield')}إعداد المساحة (للمدير فقط)</button>
</div>`;
  return { tab: 'home', html, bare: true };
}

// بعد الدخول: نحمّل البيانات من السحابة فقط (لا يُعرض شيء من بيانات الجهاز القديمة)
export function loadingView() {
  const stt = SY.status(); const bad = stt.state === 'err';
  const html = `
<div class="login">
  <div class="lg-top">
    <div class="w-logo">${icon('bolt')}</div>
    <h1>حسابات المولدة</h1>
    <p>${esc(SY.user()?.display || '')}</p>
  </div>
  <div class="card lg-card ld-card">
    ${bad ? `<p class="ld-t bad">${icon('alert')}${esc(stt.err || 'تعذّر الاتصال')}</p><p class="muted sm">تُحمَّل بياناتك من السحابة، ولا تُعرض بيانات قديمة من الجهاز. تأكد من الإنترنت ثم أعد المحاولة.</p><button class="btn primary block lg" data-act="sync-retry" data-silent="1">إعادة المحاولة</button>` : `<div class="spinner" aria-hidden="true"></div><p class="ld-t">جارٍ تحميل بياناتك من السحابة…</p><p class="muted sm">لحظات فقط</p>`}
  </div>
</div>`;
  return { tab: 'home', html, bare: true };
}

const userRow = (x) => `<div class="li"><span class="dot ${x.active ? 'ok' : 'bad'}"></span><div class="grow"><b>${esc(x.display)}</b><small>@${esc(x.username)} · ${x.role === 'manager' ? 'مدير' : x.active ? 'مشرف' : 'مشرف موقوف'}${x.role === 'supervisor' && PERMS.some((p) => (x.perms || {})[p.k] === false) ? ' · صلاحيات محدودة' : ''}</small></div>${x.role === 'manager' ? '' : `<button class="mini sq" data-act="user-menu" data-id="${x.id}" aria-label="خيارات">${icon('more')}</button>`}</div>`;
export function team() {
  if (!SY.isManager()) return notFound();
  const list = SY.teamList();
  const html = appbar({ title: 'إدارة المشرفين', sub: 'للمدير فقط', actions: abBtn('user-add', 'plus', 'مشرف جديد') }) + `
  <main class="body">
    <div class="card"><p class="muted sm">المشرف يرى نفس الشاشات عدا هذه الشاشة، وكل صلاحياته مفعّلة تلقائيًا. اضغط على ⋯ بجانب أي مشرف لتغيير صلاحياته أو كلمة مروره. التسعيرة يراها المشرف ولا يغيّرها.</p></div>
    ${list ? `<div class="card list">${list.map(userRow).join('')}</div>` : '<p class="muted sm">جارٍ التحميل…</p>'}
    <button class="btn primary block lg" data-act="user-add">${icon('plus')}مشرف جديد</button>
  </main>`;
  return { tab: 'more', html, live: 'team' };
}

/* ───────── التسعيرات (للمدير) ───────── */
export function prices() {
  const mgr = SY.isManager();
  const now = ymNow(); const year = ui.pyear;
  const cur = S.priceFor(now); const own = S.priceOwn(now);
  const st = S.stats(S.allSubs(), now);
  const hero = `<div class="hero slim"><div class="hero-main"><div class="hm-t"><small>سعر الأمبير في ${esc(ymLabel(now))}</small><strong>${cur > 0 ? money(cur) : 'غير محدد'}</strong><small>${own ? 'محدد لهذا الشهر' : mgr ? 'غير محدد، حدده الآن لتُحسب المبالغ' : 'لم يحدده المدير بعد'}</small></div></div>
    <div class="tiles two"><div class="tile"><small>أمبيرات الشهر</small><b>${fmtNum(st.amps)}</b></div><div class="tile"><small>المتوقع تحصيله</small><b>${moneyShort(st.expected)}</b></div></div></div>`;
  const rows = Array.from({ length: 12 }, (_, i) => {
    const ym = `${year}-${String(i + 1).padStart(2, '0')}`;
    const o = S.priceOwn(ym); const p = S.priceFor(ym);
    const src = o ? `محدد${o.by ? ' بواسطة ' + esc(o.by) : ''}` : 'غير محدد';
    const future = ym > now;
    return `<${mgr ? 'button' : 'div'} class="set prow ${o ? 'own' : ''} ${ym === now ? 'now' : ''} ${future ? 'fut' : ''}" ${mgr ? `data-act="price-edit" data-ym="${ym}"` : ''}>
      <span class="pm">${i + 1}</span>
      <div class="grow"><b>شهر ${i + 1}</b><small>${src}</small></div>
      <strong class="${p > 0 ? '' : 'bad'}">${p > 0 ? fmtNum(p) : '—'}</strong>${mgr ? icon('edit', 'chev') : ''}</${mgr ? 'button' : 'div'}>`;
  }).join('');
  const html = appbar({ title: 'التسعيرات', sub: mgr ? 'سعر الأمبير لكل شهر' : 'سعر الأمبير لكل شهر · للاطلاع فقط', extra: hero }) + `
  <main class="body">
    <div class="card"><p class="muted sm">${mgr ? 'لكل شهر تسعيرته، وتحدّدها يدويًا لكل شهر على حدة. الشهر غير المحدد لا تُحسب له مبالغ. يمكنك تعديل أي شهر سابق. التسديدات المسجّلة سابقًا لا تتغير.' : 'هذه تسعيرة الأمبير لكل شهر للاطلاع فقط. التسعيرة يحددها المدير وحده.'}</p></div>
    ${mgr ? `<button class="btn soft block" data-act="price-bulk" style="margin-bottom:12px">${icon('tag')}تعيين سعر لعدة أشهر دفعة واحدة</button>` : ''}
    <div class="card">
      <div class="yr"><button data-act="pyear" data-d="-1" aria-label="السنة السابقة">${icon('back')}</button><b>${year}</b><button data-act="pyear" data-d="1" aria-label="السنة التالية">${icon('next')}</button></div>
      <div class="list prices">${rows}</div>
    </div>
  </main>`;
  return { tab: 'more', html };
}

/* ───────── الأصوات ───────── */
export function sounds() {
  const st = S.settings();
  const vol = Math.round(Math.min(1, st.volume ?? 1) * 100);
  const sw = (on) => `<span class="sw ${on ? 'on' : ''}"></span>`;
  const list = SOUNDS.map((o) => `<button class="set snd" data-act="snd-play" data-id="${o.id}" data-silent="1">${icon(o.ic, 'set-ic')}<div class="grow"><b>${o.t}</b><small>${o.d}</small></div>${icon('play', 'chev')}</button>`).join('');
  const html = appbar({ title: 'الأصوات', sub: 'اضغط على أي صوت لسماعه' }) + `
  <main class="body">
    <div class="card list">
      <button class="set" data-act="toggle-sound" data-silent="1">${icon('volume', 'set-ic')}<div class="grow"><b>الأصوات</b><small>${st.sound !== false ? 'مفعّلة' : 'متوقفة'}</small></div>${sw(st.sound !== false)}</button>
      <button class="set" data-act="toggle-haptic" data-silent="1">${icon('vibrate', 'set-ic')}<div class="grow"><b>الاهتزاز</b><small>${st.haptic !== false ? 'مفعّل' : 'متوقف'}</small></div>${sw(st.haptic !== false)}</button>
    </div>
    <div class="card"><div class="card-hr"><h3 class="card-h">مستوى الصوت</h3><b id="vol-v">${vol}%</b></div><input class="vol" type="range" min="20" max="100" step="5" value="${vol}" data-vol aria-label="مستوى الصوت"></div>
    ${secH('أصوات التطبيق')}<div class="card list">${list}</div>
    <p class="hint">أصوات الإشعارات التي تصل والتطبيق مغلق هي صوت إشعار «التنبيهات» نفسه على هاتفك.</p>
  </main>`;
  return { tab: 'more', html };
}

/* ───────── الملفات الشخصية ───────── */
const ROLE = { manager: 'مدير', supervisor: 'مشرف' };
export const profAvatar = (p, big = false) => personAvatar(p, big); // أيقونة شخص ثابتة لكل حساب (بلا صور)
// الفريق: ملفي أولًا ثم الباقون (مع من أنشأهم المدير ولم يدخلوا بعد)
export function teamProfiles() {
  const me = S.myId(); const map = new Map();
  const ros = SY.roster();
  if (ros) {
    // قائمة الخادم هي المرجع: لا تظهر حسابات محذوفة ولا تغيب حسابات موجودة. الملف الشخصي يضيف الأيقونة فقط
    const icons = new Map(S.profiles().map((p) => [p.id, p.icon]));
    for (const t of ros) if (t.active !== false || t.id === me) map.set(t.id, { id: t.id, name: t.display, role: t.role, icon: icons.get(t.id), seen: t.seen, act: t.act, never: t.never });
    if (!map.has(me) && SY.user()) map.set(me, { id: me, name: SY.user().display, role: SY.user().role, icon: icons.get(me) });
  } else {
    // لم تصل القائمة بعد (أو الخادم قديم): نعتمد الملفات الشخصية المنشورة وقائمة المدير
    for (const p of S.profiles()) map.set(p.id, { id: p.id, name: p.name, role: p.role, icon: p.icon });
    for (const t of SY.teamList() || []) if (!map.has(t.id)) map.set(t.id, { id: t.id, name: t.display, role: t.role });
  }
  const all = [...map.values()].filter((p) => p.name);
  const mine = all.filter((p) => p.id === me); const others = all.filter((p) => p.id !== me);
  others.sort((a, b) => (a.role === 'manager' ? 0 : 1) - (b.role === 'manager' ? 0 : 1) || a.name.localeCompare(b.name, 'ar'));
  return [...mine, ...others];
}
// حالة الحضور: نقطة خضراء ونصّ «نشط الآن» أو «آخر ظهور …» (أنا نشط دائمًا)
const presence = (p, isMe) => {
  const on = isMe || p.act;
  if (on) return { on: true, txt: 'نشط الآن' };
  return { on: false, txt: p.seen ? `آخر ظهور ${seenText(p.seen)}` : p.never ? 'لم يفتح النسخة الجديدة بعد' : '' };
};
const profCard = (p, isMe) => { const pr = presence(p, isMe); return `<div class="prof ${isMe ? 'me' : ''}">
  <span class="avw">${profAvatar(p, true)}${pr.on ? '<i class="actdot"></i>' : ''}</span>
  <div class="grow"><b style="white-space:nowrap">${esc(p.name)}${isMe ? ' <small class="you">(أنت)</small>' : ''}</b><div class="pmeta"><span class="chip ${p.role === 'manager' ? 'paid' : 'free'}">${ROLE[p.role] || 'مشرف'}</span>${pr.txt ? `<span class="seen ${pr.on ? 'on' : ''}">${pr.on ? '<i></i>' : ''}${pr.txt}</span>` : ''}</div></div>
  ${isMe ? '' : `<button class="chat-btn" data-act="go" data-to="/chat/${p.id}" aria-label="دردشة">${icon('chat')}${S.chatUnreadFrom(p.id) ? `<i class="badge">${S.chatUnreadFrom(p.id)}</i>` : ''}</button>`}
</div>`; };

export function more() {
  const st = S.settings();
  const gens = S.generators();
  const team = SY.user() ? teamProfiles() : [];
  const html = appbar({ title: 'المزيد', back: false, sub: 'الإعدادات والبيانات' }) + `
  <main class="body cols">
    ${team.length ? `${secH('الفريق')}<div class="card profs">${team.map((p) => profCard(p, p.id === S.myId())).join('')}</div>` : ''}
    ${SY.isManager() && SY.user() ? `<div class="card list">${setRow('users', 'إدارة المشرفين', 'إنشاء حسابات المشرفين والتحكم بها', 'go', 'data-to="/team"')}</div>` : ''}
    ${secH('الحساب والتسعير')}
    <div class="card list">
      ${SY.user() ? '' : setRow('user', 'اسمك', esc(st.user || 'غير محدد'), 'set-user')}
      ${setRow('tag', 'التسعيرات', `${SY.isManager() ? 'سعر الأمبير لكل شهر' : 'للاطلاع فقط'} · الحالي ${S.priceFor(ymNow()) > 0 ? money(S.priceFor(ymNow())) : 'غير محدد'}`, 'go', 'data-to="/prices"')}
    </div>
    ${SY.can('books') ? `${secH('حساباتي')}<div class="card list">${setRow('wallet', 'الواردات والمصروفات', 'واردات المشرفين والخارجية · مصروفات نقدًا ودَينًا', 'go', 'data-to="/books"')}</div>` : ''}
    ${secH('الهيكل')}
    <div class="card list">
      ${gens.map((g) => `<a class="set" href="#/gen/${g.id}">${icon('gen', 'set-ic')}<div class="grow"><b>${esc(g.name)}</b><small>${S.subsOfGen(g.id).length} مشترك</small></div>${icon('next', 'chev')}</a>`).join('')}
      ${SY.can('subs') ? setRow('plus', 'إضافة مولدة', '', 'add-gen') : ''}
    </div>
    ${secH('العرض')}
    <div class="card list">
      ${setRow('volume', 'الأصوات', st.sound !== false ? 'مفعّلة' : 'متوقفة', 'go', 'data-to="/sounds"')}
      ${setRow('moon', 'المظهر', { auto: 'تلقائي', light: 'فاتح', dark: 'داكن' }[st.theme], 'cycle-theme')}
    </div>
    ${secH('البيانات')}
    <div class="card list">
      ${SY.can('subs') ? setRow('list', 'إدخال سريع من نص', 'انسخ الأسماء من الدفتر دفعة واحدة', 'go', 'data-to="/import"') : ''}
      ${setRow('phone', 'أرقام الهواتف', 'من لديه رقم ومن ليس لديه', 'go', 'data-to="/phones"')}
      ${SY.can('subs') ? setRow('users', 'استيراد مشتركين سابقين', 'مشترك بأشهره السابقة: أمبيرات وأيام كل شهر ومسدد أو لا', 'import-sub') : ''}
      ${SY.can('subs') ? setRow('edit', 'تعديل المشتركين المستوردين', 'كل المشتركين (الأحدث أعلاه): عدّل بياناتهم وأشهرهم', 'import-edit') : ''}
      ${setRow('clock', 'سجل النشاط', 'من فعل ماذا ومتى', 'go', 'data-to="/log"')}
      ${SY.can('data') ? setRow('download', 'تصدير نسخة احتياطية', 'للطوارئ · تُحفظ في مكان تختاره', 'export-backup') : ''}
      ${SY.can('mgr') ? setRow('upload', 'استيراد نسخة احتياطية', 'عملية خطرة · تستبدل بيانات الحساب بما في الملف', 'import-backup') : ''}
    </div>
    <div id="push-slot"></div>
    ${secH('الطباعة')}
    <div class="card list">${setRow('printer', 'الطابعة', printerName() ? `المحددة: ${esc(printerName())}` : 'غير محددة · اضغط للاختيار', 'printer-pick')}${setRow('check', 'طباعة تجريبية', 'تأكد من وضوح الطباعة', 'printer-test')}${setRow('printer', 'الطباعة التلقائية', st.autoPrint !== false ? 'مفعّلة: يُطبع الوصل فور أي تسديد' : 'متوقفة', 'toggle-autoprint')}</div>
    ${secH('الأمان')}
    <div class="card list">${setRow('lock', 'قفل التطبيق', esc(lockSummary()), 'lock-open')}</div>
    ${secH('التطبيق')}

    <p class="foot">حسابات المولدة · الإصدار <bdi>1.2.${currentBuild() || 0}</bdi> · برمجة رضوان${window.__wv ? ` · <bdi>WebView ${window.__wv}</bdi>` : ''}</p>
  </main>`;
  return { tab: 'more', html };
}

/* ───────── الدردشة ───────── */
const REQ_ST = { pending: ['قيد الانتظار', 'clock'], done: ['تم الحذف', 'check'], rejected: ['رُفض الطلب', 'x'] };
const hm12 = (ts) => { const d = new Date(ts); const h = d.getHours(); return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`; };
export function chatListHtml(id) {
  const msgs = S.chatWith(id); const me = S.myId();
  if (!msgs.length) return `<div class="empty">${icon('chat', 'big')}<h3>ابدأ المحادثة</h3><p>الرسائل رسمية وتصل للطرف الآخر كإشعار حتى والتطبيق مغلق.</p></div>`;
  let day = ''; const p2 = (n) => String(n).padStart(2, '0');
  return msgs.map((m) => {
    const d = new Date(m.at); const dk = `${d.getFullYear()}/${p2(d.getMonth() + 1)}/${p2(d.getDate())}`;
    const sep = dk !== day ? `<div class="cdate"><span>${dk}</span></div>` : ''; day = dk;
    const tm = hm12(m.at);
    if (m.req && m.req.type === 'delsub') {
      // بطاقة طلب حذف مشترك: يرسلها المشرف، والمدير يؤكد (بمعادلة) أو يرفض
      const st = REQ_ST[m.req.status] ? m.req.status : 'pending'; const mine = m.from === me;
      const sub = S.ix().sub.get(m.req.subId); const loc = sub ? S.pathText(sub) : '';
      return `${sep}<div class="bub req ${mine ? 'mine' : 'theirs'} ${st}"><div class="req-h">${icon('trash')}<b>طلب حذف مشترك</b></div>
        <p class="req-n">${esc(m.req.subName)}</p>${loc ? `<span class="req-loc">${esc(loc)}</span>` : ''}
        <div class="req-st ${st}">${icon(REQ_ST[st][1])}<span>${mine && st === 'pending' ? 'بانتظار قرار المدير' : REQ_ST[st][0]}</span></div>
        ${!mine && st === 'pending' && SY.isManager() ? `<div class="req-btns"><button class="btn danger sm" data-act="req-confirm" data-id="${m.id}">تأكيد الحذف</button><button class="btn ghost sm" data-act="req-reject" data-id="${m.id}">رفض</button></div>` : ''}
        <small>${tm}</small></div>`;
    }
    return `${sep}<div class="bub ${m.from === me ? 'mine' : 'theirs'}"><p>${esc(m.body)}</p><small>${tm}</small></div>`;
  }).join('');
}
export function chatView({ id }) {
  const other = teamProfiles().find((p) => p.id === id) || { id, name: 'مستخدم', role: 'supervisor' };
  const html = `<header class="appbar chat-hd"><div class="ab-row"><button class="ab-btn" data-act="back" aria-label="رجوع">${icon('back')}</button>${profAvatar(other)}<div class="ab-title"><h1>${esc(other.name)}</h1><p>${ROLE[other.role] || 'مشرف'}</p></div></div></header>
  <main class="body chat-body"><div id="chat-list">${chatListHtml(id)}</div></main>
  <form class="chat-bar" data-form="chat" data-to="${id}"><input name="body" placeholder="اكتب رسالة…" autocomplete="off" enterkeyhint="send"><button class="send" type="submit" aria-label="إرسال">${icon('send')}</button></form>`;
  return { tab: 'more', html, bare: true, live: 'chat' };
}

/* ───────── طلب تعديل ───────── */
export function requestView() {
  const reqs = JSON.parse(localStorage.getItem('gl.reqs') || '[]').slice(0, 8);
  const html = appbar({ title: 'طلب تعديل', sub: 'يصل المبرمج عبر واتساب' }) + `
  <main class="body" id="req-body">
    <div id="req-main"></div>
    ${reqs.length ? `${secH('طلباتي السابقة')}<div class="card list">${reqs.map((r) => `<div class="li"><span class="n-ic ${r.type === 'voice' ? 'info' : 'warn'}">${icon(r.type === 'voice' ? 'mic' : 'text')}</span><div class="grow"><b>${esc(r.type === 'voice' ? 'تسجيل صوتي' : r.text.slice(0, 60))}</b><small>${new Date(r.at).toLocaleString('en-GB')}</small></div><button class="mini sq" data-act="req-resend" data-id="${r.id}" aria-label="إعادة إرسال">${icon('send')}</button></div>`).join('')}</div>` : ''}
  </main>`;
  return { tab: 'more', html, live: 'request' };
}

/* ───────── تسليم التطبيق ───────── */
export function handoverView() {
  if (!SY.isManager()) return notFound();
  const sup = (SY.teamList() || []).filter((u) => u.role === 'supervisor');
  const me = SY.user();
  const html = appbar({ title: 'تسليم التطبيق', sub: 'للمدير فقط' }) + `
  <main class="body">
    <div class="banner warn">${icon('alert')}<span>خطوة لا رجعة فيها: تُحذف بيانات المشتركين والديون والتسديدات والملاحظات والحسابات المالية من كل الأجهزة. صدّر ما تحتاجه قبل ذلك.</span></div>
    <form class="card" data-form="handover" id="hv-form">
      <h3 class="card-h">ما يُحذف</h3>
      <label class="permrow" style="border-top:0"><input type="checkbox" name="keep" checked><span class="sw"></span><div class="grow"><b>إبقاء المولدات والفيزات والكابينات</b><small>موقوف: يُحذف الهيكل كله أيضًا</small></div></label>
      <h3 class="card-h" style="margin-top:14px">حذف حسابات المشرفين</h3>
      ${sup.length ? sup.map((u) => `<label class="permrow"><input type="checkbox" name="del_${u.id}"><span class="sw"></span><div class="grow"><b>${esc(u.display)}</b><small>@${esc(u.username)}</small></div></label>`).join('') : '<p class="muted sm">لا توجد حسابات مشرفين.</p>'}
      <h3 class="card-h" style="margin-top:14px">حساب المدير</h3>
      <p class="muted sm" style="margin-bottom:10px">الحساب الباقي: <b>${esc(me ? me.display : '')}</b> · @${esc(me ? me.username : '')}</p>
      <label class="field"><span>كلمة مرور جديدة للمدير (6 أحرف فأكثر)</span><input name="pw" dir="ltr" value="${ui.hvPw || (ui.hvPw = genPw())}" autocomplete="off" required></label>
      <p class="hint">تُطبع مع اسم المستخدم في بطاقة تسلّمها للمدير.</p>
      <label class="field"><span>للتأكيد اكتب كلمة: <b>تصفير</b></span><input name="ok" autocomplete="off" required></label>
      <button class="btn danger block lg" type="submit">${icon('trash')}تصفير وتسليم</button>
    </form>
  </main>`;
  return { tab: 'more', html, live: 'team' };
}
const genPw = () => { const c = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = ''; for (let i = 0; i < 8; i++) s += c[Math.floor(Math.random() * c.length)]; return s; };

export function log() {
  const l = S.raw().log;
  const html = appbar({ title: 'سجل النشاط', sub: `${l.length} عملية` }) + `<main class="body">${l.length ? `<div class="card list">${l.slice(0, 200).map((x) => `<div class="li tap" data-act="log-open" data-id="${x.id}"><span class="dot"></span><div class="grow"><b>${esc(x.text)}</b><small>${S.byName(x) ? `<span class="who-b">${esc(S.byName(x))}</span> · ` : ''}${new Date(x.at).toLocaleString('en-GB')}</small></div>${icon('next', 'chev')}</div>`).join('')}</div>` : empty('clock', 'لا يوجد نشاط بعد', '')}</main>`;
  return { tab: 'more', html };
}

/* ───────── الإدخال السريع ───────── */
/* ───────── أرقام الهواتف ───────── */
export function phonesList() {
  const q = ui.q.trim(); const f = ui.pfilter;
  let list = S.allSubs().filter((s) => !s.deleted);
  const has = (s) => !!String(s.phone || '').trim();
  list = list.filter((s) => (f === 'all' || (f === 'has' ? has(s) : !has(s))) && (!q || s.name.includes(q) || String(s.phone || '').includes(normDigits(q))));
  list.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  if (!list.length) return empty('search', 'لا نتائج', 'غيّر البحث أو التصفية.');
  return `<div class="card list">${list.map((s) => {
    const ok = !!iqPhone(s.phone);
    return `<div class="srow" data-act="phone-edit" data-id="${s.id}">${subscriberAvatar(s)}<div class="grow"><b>${esc(s.name)}</b><small>${esc(S.pathText(s))}</small></div>
      <div class="rt">${has(s) ? `<b dir="ltr" class="${ok ? '' : 'owe'}">${esc(normDigits(s.phone))}</b>${ok ? '' : '<small class="owe">رقم غير صالح</small>'}` : `<span class="chip debt">بلا رقم</span>`}</div></div>`;
  }).join('')}</div>`;
}
export function phones() {
  const all = S.allSubs().filter((s) => !s.deleted); const nHas = all.filter((s) => String(s.phone || '').trim()).length;
  const chips = [['all', 'الكل', all.length], ['has', 'لديهم رقم', nHas], ['none', 'بلا رقم', all.length - nHas]];
  const html = appbar({ title: 'أرقام الهواتف', sub: `${nHas} لديهم رقم · ${all.length - nHas} بلا رقم` }) + `
  <div class="toolbar">
    <label class="search">${icon('search')}<input id="q" type="search" placeholder="ابحث بالاسم أو الرقم" value="${esc(ui.q)}" autocomplete="off"></label>
    <div class="chips">${chips.map(([k, t, n]) => `<button class="fc ${ui.pfilter === k ? 'on' : ''}" data-act="pfilter" data-k="${k}">${t} <i class="cnt">${n}</i></button>`).join('')}</div>
  </div>
  ${nHas ? `<div class="body" style="padding-bottom:0"><button class="btn soft block" data-act="export-contacts">${icon('upload')}تصدير كل الأرقام (${fmtNum(nHas)}) إلى جهات الهاتف</button></div>` : ''}
  <main class="body" id="list">${phonesList()}</main>`;
  return { tab: 'more', html, live: 'phones' };
}

export function importView() {
  const cabs = [];
  for (const g of S.generators()) for (const p of S.phasesOf(g.id)) for (const c of S.cabinetsOf(p.id)) cabs.push({ g, p, c });
  const html = appbar({ title: 'إدخال سريع', sub: 'انقل الدفتر دفعة واحدة' }) + `
  <main class="body">
    ${cabs.length ? `<form class="card" data-form="import">
      <label class="field"><span>الموقع</span><select name="cab">${cabs.map(({ g, p, c }) => `<option value="${c.id}">${esc(shortGen(g.name))} › ${esc(shortPhase(p.name))} › ${esc(c.name)}</option>`).join('')}</select></label>
      <label class="field"><span>الأسماء (سطر لكل مشترك)</span>
        <textarea name="text" rows="9" id="imp-text" placeholder="26 أحمد صالح 6&#10;27 إبراهيم طه 4&#10;29 محمود علي 3&#10;29 حمد جاسم 2"></textarea></label>
      <p class="hint">الصيغة: <b>رقم الجوزة</b> ثم <b>الاسم</b> ثم <b>الأمبيرات</b>. تكرار نفس الرقم يضيف شريكًا على نفس الجوزة.</p>
      <div id="imp-prev" class="imp-prev"></div>
      <button class="btn primary block lg" type="submit">استيراد</button>
    </form>` : `<div class="card">${empty('box', 'أنشئ كابينة أولًا', 'يحتاج الإدخال السريع إلى كابينة.', '<a class="btn primary" href="#/home">الرئيسية</a>')}</div>`}
  </main>`;
  return { tab: 'more', html, live: 'import' };
}

export const routes = {
  home, gen: generator, table: tableView, chat: chatView, request: requestView, cab: cabinet, sub: subscriber, notes, subs, debts, more, log, import: importView, phones, books, incomes, expenses, party, team, prices, sounds,
};
export { ymAdd, ymParse };
