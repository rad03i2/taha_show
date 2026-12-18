import { editor, mountPhoto } from './photos.js';
// النماذج (النوافذ السفلية) والإجراءات
import * as SY from './sync.js';
import { esc, fmtNum, ymNow, ymLabel, ymAdd, ymParse, ymOf, ymRange, MONTHS, normDigits, parseNum, shortGen, shortPhase, CUR, iqPhone } from './util.js';
import * as S from './store.js';
import { applyDigits, refreshWords, icon, money, openSheet, closeSheet, closeAllSheets, confirmBox, mathBox, toast, hideToast, empty } from './ui.js';
import { nav } from './nav.js';
import { dt, ui, subRow, monthTiles, CONN_STATES, avatar, subscriberAvatar, chatListHtml } from './views.js';
import { sfx, haptic } from './fx.js';
import { PERMS } from './perms.js';
import { startWatch, stopWatch, askPowerOnce, power } from './push.js';
import { checkUpdate, downloadAndInstall, install, currentBuild } from './update.js';
import { openLockSettings } from './lock.js';
import { zoomBy, fitView } from './table.js';
import { printMenu, printReceipt, printStatement, printDebt, pickPrinter, printTest, autoPrintReceipt, printerSaved, canPrintNative, shareReceipt, shareDebt, printCred } from './print.js';
import * as RQ from './request.js';
import { pickContact } from './contacts.js';
const autoWillPrint = () => S.settings().autoPrint !== false && canPrintNative() && printerSaved();
// أزرار التوست بعد التسديد: مشاركة دائمًا، وطباعة فقط إن لم تكن الطباعة تلقائية
const printExtra = (rid, auto = false) => (rid ? [...(auto ? [] : [{ label: 'طباعة', ic: 'printer', fn: () => printReceipt(rid) }]), { label: 'مشاركة', ic: 'upload', fn: () => shareReceipt(rid) }] : undefined);
const noPriceMsg = (ym) => `الشهر ${ymLabel(ym)} ليس له تسعيرة محددة. ${SY.isManager() ? 'حدّدها من «المزيد ← التسعيرات» ثم سدّد.' : 'راجع المدير ليحدد تسعيرته.'}`;

const allCabinets = () => {
  const out = [];
  for (const g of S.generators()) for (const p of S.phasesOf(g.id)) {
    for (const c of S.cabinetsOf(p.id)) out.push({ g, p, c });
    // المشترك قد يكون داخل الفيز دون كابينة: خيار جاهز لكل فيز (تُنشأ كابينة «خارج الكابينات» عند أول استعمال)
    if (!S.cabinetsOf(p.id).some((c) => c.loose)) out.push({ g, p, c: { id: `loose:${p.id}`, name: 'بدون كابينة (داخل الفيز)' } });
  }
  return out;
};
const cabPhase = (id) => (String(id || '').startsWith('loose:') ? String(id).slice(6) : S.ix().cab.get(id)?.phaseId);
const realCab = (id) => (String(id || '').startsWith('loose:') ? S.ix().cab.get(`loose-${String(id).slice(6)}`)?.id : id);
// المشرف لا يحذف مشتركين (ولا بالجملة عبر حذف جوزة/كابينة/مولدة تحتوي مشتركين): الحذف للمدير أو بطلب منه
const noSubsGuard = (n) => { if (SY.isManager() || !n) return false; toast('لا يمكن حذف ما فيه مشتركون. أرسل طلب حذف كل مشترك إلى المدير.'); return true; };
const menuItem = (ic, t, act, data = '', danger = false) => `<button class="menu-i ${danger ? 'danger' : ''}" data-act="${act}" data-close="1" ${data}>${icon(ic)}<span>${t}</span></button>`;
const menuSheet = (title, items) => openSheet(`<h3 class="sh-title">${esc(title)}</h3><div class="menu">${items.join('')}</div>`);

/* ───────── محرّر حقل واحد ───────── */
function promptSheet({ title, label, value = '', mode = 'text', hint = '', extra = '', onSave }) {
  const w = openSheet(`<form data-form="prompt"><h3 class="sh-title">${esc(title)}</h3>
    <label class="field"><span>${esc(label)}</span><input name="v" value="${esc(value)}" inputmode="${mode}" autocomplete="off" autofocus></label>
    ${extra ? `<label class="field"><span>${esc(extra)}</span><input name="x" autocomplete="off"></label>` : ''}
    ${hint ? `<p class="hint">${esc(hint)}</p>` : ''}
    <button class="btn primary block lg" type="submit">حفظ</button></form>`);
  w.querySelector('form')._save = onSave;
}

/* ───────── المشترك ───────── */
const monthSel = (ym, day) => {
  const { y, m } = ymParse(ym); const cy = new Date().getFullYear();
  const years = []; for (let i = cy - 4; i <= cy + 1; i++) years.push(i);
  const dim = new Date(y, m, 0).getDate(); const d = Math.min(Math.max(1, +day || 1), dim);
  return `<div class="three"><label><small>اليوم</small><select name="sd">${Array.from({ length: dim }, (_, i) => i + 1).map((n) => `<option value="${n}" ${n === Math.min(d, dim) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label><small>الشهر</small><select name="sm">${MONTHS.map((n, i) => `<option value="${i + 1}" ${i + 1 === m ? 'selected' : ''}>شهر ${i + 1}</option>`).join('')}</select></label>
    <label><small>السنة</small><select name="sy">${years.map((yy) => `<option ${yy === y ? 'selected' : ''}>${yy}</option>`).join('')}</select></label></div>`;
};

// تاريخ حر (يوم/شهر/سنة) من نص YYYY-MM-DD
const dateSel = (pre, iso) => {
  const [y, m, d] = String(iso).split('-').map(Number); const cy = new Date().getFullYear();
  const years = []; for (let i = cy - 4; i <= cy + 2; i++) years.push(i);
  return `<div class="three"><label><small>اليوم</small><select name="${pre}d">${Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => i + 1).map((n) => `<option ${n === d ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label><small>الشهر</small><select name="${pre}m">${MONTHS.map((n, i) => `<option value="${i + 1}" ${i + 1 === m ? 'selected' : ''}>شهر ${i + 1}</option>`).join('')}</select></label>
    <label><small>السنة</small><select name="${pre}y">${years.map((yy) => `<option ${yy === y ? 'selected' : ''}>${yy}</option>`).join('')}</select></label></div>`;
};
// عدد أيام الشهر الحقيقي (28/29/30/31): قائمة اليوم تتبع الشهر والسنة المختارين
document.addEventListener('change', (e) => {
  const t = e.target; if (!t || t.tagName !== 'SELECT' || !t.form) return;
  const mm = /^(.*)([my])$/.exec(t.name || ''); if (!mm) return;
  const f = t.form.elements; const dS = f[mm[1] + 'd']; const mS = f[mm[1] + 'm']; const yS = f[mm[1] + 'y'];
  if (!dS || !mS || !yS || dS.tagName !== 'SELECT') return;
  const n = new Date(+yS.value, +mS.value, 0).getDate(); const cur = Math.min(+dS.value || 1, n);
  dS.innerHTML = Array.from({ length: n }, (_, i) => `<option ${i + 1 === cur ? 'selected' : ''}>${i + 1}</option>`).join(''); dS.value = String(cur);
  applyDigits(dS);
});
const readDate = (fd, pre) => { const y = +fd.get(pre + 'y'); const m = +fd.get(pre + 'm'); const d = Math.min(+fd.get(pre + 'd'), new Date(y, m, 0).getDate()); return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; };

export function subSheet({ cabinetId, connectionId, subId } = {}) {
  const I = S.ix();
  const sub = subId ? I.sub.get(subId) : null;
  const conn = connectionId ? I.conn.get(connectionId) : null;
  const needCab = !sub && !conn && !cabinetId;
  const cabs = allCabinets();
  if (needCab && !cabs.length) { toast('أنشئ كابينة أولًا'); return; }
  const cabId = cabinetId || cabs[0]?.c.id;
  const phaseId = cabPhase(cabId);
  const showNo = !sub && !conn;
  const title = sub ? 'تعديل المشترك' : conn ? `شريك على الجوزة ${conn.no}` : 'مشترك جديد';
  const w = openSheet(`<form data-form="sub" data-sub="${subId || ''}" data-conn="${connectionId || ''}" data-cab="${cabId || ''}">
    <h3 class="sh-title">${title}</h3>
    ${editor}
    ${sub ? `<button type="button" class="btn soft block" data-move>${icon('grid')}تغيير الموقع (الكابينة والجوزة)</button>` : ''}
    ${needCab ? `<label class="field"><span>الموقع</span><select name="cab">${cabs.map(({ g, p, c }) => `<option value="${c.id}" ${c.id === cabId ? 'selected' : ''}>${esc(shortGen(g.name))} › ${esc(shortPhase(p.name))} › ${esc(c.name)}</option>`).join('')}</select></label>` : ''}
    <label class="field"><span>الاسم الرباعي</span><input name="name" value="${esc(sub?.name || '')}" autocomplete="off" required ${sub ? '' : 'autofocus'}></label>
    <div class="two">
      <div class="field"><span>الأمبيرات</span><div class="stepper" data-amps><button type="button" data-astep="-1" aria-label="أنقص">−</button><input name="amps" inputmode="decimal" value="${sub ? (sub.ampMode ? esc(S.ampLabel(sub)) : fmtNum(sub.amps)) : '1'}" ${sub && sub.ampMode ? 'readonly' : ''}><input type="hidden" name="ampmode" value="${sub?.ampMode || ''}"><button type="button" data-astep="1" aria-label="زِد">+</button></div></div>
      ${showNo ? `<label class="field"><span>رقم الجوزة</span><input name="no" inputmode="numeric" value="${phaseId ? S.nextNo(phaseId) : ''}" data-auto="1" autocomplete="off"></label>` : `<div class="field"><span>الهاتف</span><input name="phone" inputmode="tel" value="${esc(sub?.phone || '')}" autocomplete="off"><button type="button" class="link ct-link" data-contact>${icon('phone')}جلب من جهات الاتصال</button></div>`}
    </div>
    ${sub ? `<label class="field" id="ar-f" hidden><span>سبب التعلية / التوطية (اختياري)</span><input name="areason" placeholder="اكتب السبب بنفسك" autocomplete="off"></label>` : ''}
    <div class="field"><span>نوع الأمبير (اختياري)</span><input name="atype" value="${esc(sub?.ampType || '')}" placeholder="اكتب النوع أو اخترْه" autocomplete="off"><div class="atypes">${S.ampTypes().map((t) => `<button type="button" class="chip due" data-atype="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>
    ${showNo ? `<p class="hint good" id="no-hint" hidden></p><label class="field"><span>الهاتف (اختياري)</span><input name="phone" inputmode="tel" autocomplete="off"></label><button type="button" class="link ct-link" data-contact>${icon('phone')}جلب من جهات الاتصال</button><label class="field"><span>${icon('note')}ملاحظة (اختياري)</span><textarea name="snote" rows="2" placeholder="اكتب ما تشاء: مثال: الجوزة عاطلة…"></textarea></label>` : ''}
    <details class="adv"><summary>${icon('calendar')}الحساب يبدأ من</summary>${monthSel(sub?.startYM || ymNow(), sub ? sub.startDay || 1 : new Date().getDate())}<p class="hint">الأشهر قبل هذا التاريخ لا تُحسب ديونًا. للمشترك القديم اختر شهر بدء الدفتر.</p></details>
    ${!sub && SY.can('debts') ? `<div class="field ob"><span>رصيد سابق (اختياري)</span><div class="imp-x"><label class="imp-ck"><input type="checkbox" name="obk" value="debt"><span>نطلبه</span></label><label class="imp-ck"><input type="checkbox" name="obk" value="credit"><span>يطلبنا</span></label><input name="obamt" data-money inputmode="decimal" placeholder="المبلغ (د.ع)" autocomplete="off" hidden></div></div>` : ''}
    ${!sub && S.generators().some((g) => S.priceFor(ymNow(), g.id) > 0) ? `<label class="permrow" style="border-top:0"><input type="checkbox" name="prepay" checked><span class="sw"></span><div class="grow"><b>الشهر الأول مدفوع مقدّمًا</b><small>يُسجَّل الآن استلام شهر ${esc(ymLabel(ymNow()))}، ثم يبدأ التسديد في الأول من كل شهر</small></div></label>` : ''}
    <button class="btn primary block lg" type="submit">${sub ? 'حفظ التعديلات' : 'إضافة'}</button>
  </form>`, {
    onMount: (el) => {
      const form = el.querySelector('form');
      mountPhoto(form, sub?.photo, toast);
      const noEl = form.elements.no; const hint = el.querySelector('#no-hint'); const cabSel = form.elements.cab;
      const obs = [...form.querySelectorAll('input[name="obk"]')]; const oba = form.elements.obamt;
      obs.forEach((c) => c.addEventListener('change', () => { obs.forEach((x) => { if (x !== c) x.checked = false; }); if (oba) { oba.hidden = !obs.some((x) => x.checked); if (c.checked) oba.focus(); } }));
      const mv = form.querySelector('[data-move]'); if (mv) mv.onclick = () => { closeSheet(); setTimeout(() => moveSheet(subId), 230); };
      const check = () => {
        if (!noEl) return;
        const cid = realCab(cabSel ? cabSel.value : form.dataset.cab);
        const n = parseInt(normDigits(noEl.value), 10);
        const ex = S.connsOf(cid).find((c) => c.no === n);
        const subsOn = ex ? S.subsOfConn(ex.id) : [];
        hint.hidden = !ex;
        hint.textContent = ex ? `الجوزة ${n} موجودة (${subsOn.map((s) => s.name).join('، ')}) — سيُضاف كشريك على نفس الجوزة.` : '';
      };
      // الأمبيرات: ... 2 ← 1 ← بدون أمبيرية ← أمبيرية مجانية (والعكس بالزر +). الحالتان الأخيرتان لا تُحتسبان على شيء.
      const ai = form.elements.amps; const am = form.elements.ampmode; const LAB = { none: 'بدون أمبيرية', free: 'أمبيرية مجانية' };
      const paint = () => { ai.readOnly = !!am.value; if (am.value) ai.value = LAB[am.value]; };
      form.addEventListener('click', (e) => {
        const b = e.target.closest('[data-astep]'); if (!b) return;
        if (+b.dataset.astep < 0) {
          if (am.value === 'none') am.value = 'free';
          else if (!am.value) { const v = parseNum(ai.value) || 1; if (v - 1 >= 1) ai.value = v - 1; else am.value = 'none'; }
        } else if (am.value === 'free') am.value = 'none';
        else if (am.value === 'none') { am.value = ''; ai.value = 1; }
        else ai.value = (parseNum(ai.value) || 0) + 1;
        paint();
      });
      paint();
      const arF = el.querySelector('#ar-f');
      if (arF) { const a0 = sub.amps; const m0 = sub.ampMode || ''; const chk = () => { arF.hidden = !(!am.value && parseNum(ai.value) !== a0 && a0 > 0 && parseNum(ai.value) > 0 && !m0); }; form.addEventListener('input', chk); form.addEventListener('click', () => setTimeout(chk, 0)); }
      el.querySelectorAll('[data-atype]').forEach((b) => { b.onclick = () => { form.elements.atype.value = b.dataset.atype; }; });
      // رقم الجوزة التلقائي (التالي في الفيز: الأول 1 ثم 2 ...) يتبع تغيير الموقع ما لم يعدّله المستخدم بنفسه
      if (cabSel) cabSel.addEventListener('change', () => { if (noEl && (noEl.dataset.auto === '1' || !noEl.value.trim())) { noEl.value = S.nextNo(cabPhase(cabSel.value)); noEl.dataset.auto = '1'; } check(); });
      if (noEl) noEl.addEventListener('input', () => { noEl.dataset.auto = ''; check(); });
      // جلب الاسم والرقم من جهات اتصال الهاتف (الاسم لا يُستبدل إن كان مكتوبًا)
      el.querySelectorAll('[data-contact]').forEach((b) => { b.onclick = async () => {
        const c = await pickContact(); if (!c) return;
        if (c.phone) form.elements.phone.value = c.phone;
        if (c.name && !form.elements.name.value.trim()) form.elements.name.value = c.name;
      }; });
    },
  });
  return w;
}

// تغيير رقم هاتف المشترك مباشرة (من شاشة «أرقام الهواتف»): حقل + جلب من جهات الاتصال
function phoneSheet(subId) {
  const sub = S.ix().sub.get(subId); if (!sub) return;
  const w = openSheet(`<form data-form="phone" data-id="${subId}">
    <h3 class="sh-title">رقم هاتف ${esc(sub.name)}</h3>
    <label class="field"><span>رقم الهاتف</span><input name="phone" inputmode="tel" value="${esc(normDigits(sub.phone || ''))}" placeholder="07XXXXXXXXX" autocomplete="off" autofocus></label>
    <button type="button" class="link ct-link" data-contact>${icon('phone')}جلب من جهات الاتصال</button>
    <button class="btn primary block lg" type="submit">حفظ</button>
  </form>`, {
    onMount: (el) => {
      const f = el.querySelector('form');
      el.querySelector('[data-contact]').onclick = async () => { const c = await pickContact(); if (c && c.phone) f.elements.phone.value = normDigits(c.phone); };
    },
  });
  return w;
}
// تصدير كل أرقام المشتركين إلى جهات الهاتف دفعة واحدة (ليفتح واتساب محادثاتهم مباشرة)
async function exportContacts() {
  const list = S.allSubs().filter((x) => !x.deleted && iqPhone(x.phone)).map((x) => ({ n: x.name, p: `+${iqPhone(x.phone)}` }));
  if (!list.length) return toast('لا توجد أرقام صالحة للتصدير');
  const Pl = window.Capacitor && window.Capacitor.Plugins;
  if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() && Pl && Pl.GLContacts && Pl.GLContacts.exportAll) {
    toast('جارٍ التصدير…');
    try { const r = await Pl.GLContacts.exportAll({ items: list }); hideToast(); toast(`تم تصدير ${fmtNum(r.added)} جهة${r.skipped ? ` (${fmtNum(r.skipped)} محفوظة مسبقًا)` : ''}. قد يحتاج واتساب لحظات ليتعرّف عليها`); }
    catch (e) { hideToast(); toast(String(e && e.message) === 'denied' ? 'يلزم السماح بإذن جهات الاتصال' : 'تعذّر التصدير'); }
    return;
  }
  // المتصفح: ملف vCard
  const esc2 = (t) => String(t).replace(/[\\,;]/g, ' ');
  const vcf = list.map((c) => `BEGIN:VCARD\nVERSION:3.0\nFN:${esc2(c.n)}\nN:${esc2(c.n)};;;;\nTEL;TYPE=CELL:${c.p}\nEND:VCARD`).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([vcf], { type: 'text/vcard' })); a.download = 'contacts.vcf'; document.body.appendChild(a); a.click(); a.remove();
  toast(`نُزّل ملف ${fmtNum(list.length)} جهة اتصال`);
}

// نقل المشترك: الموقع (مولدة › فيز › كابينة أو خارج كابينة) ورقم الجوزة
export function moveSheet(subId) {
  const sub = S.ix().sub.get(subId); if (!sub) return;
  if (!SY.can('subs')) return toast('ليست لديك صلاحية التعديل');
  const { cab: cur, conn } = S.pathOf(sub);
  const cabs = allCabinets(); const here = cur && !cur.loose ? cur.id : cur ? `loose:${cur.phaseId}` : '';
  const w = openSheet(`<form data-form="move" data-id="${subId}">
    <h3 class="sh-title">تغيير موقع المشترك</h3>
    <div class="who">${subscriberAvatar(sub)}<div class="grow"><b>${esc(sub.name)}</b><small>الآن: ${esc(S.pathText(sub))}${conn ? ` · جوزة ${conn.no}` : ''}</small></div></div>
    <label class="field"><span>الموقع</span><select name="cab">${cabs.map(({ g, p, c }) => `<option value="${c.id}" ${c.id === here ? 'selected' : ''}>${esc(shortGen(g.name))} › ${esc(shortPhase(p.name))} › ${esc(c.name)}</option>`).join('')}</select></label>
    <label class="field"><span>رقم الجوزة</span><input name="no" inputmode="numeric" value="${conn ? conn.no : ''}" autocomplete="off"></label>
    <p class="hint good" id="mv-hint" hidden></p>
    <button class="btn primary block lg" type="submit">${icon('check')}نقل</button>
  </form>`, {
    onMount: (el) => {
      const form = el.querySelector('form'); const sel = form.elements.cab; const noEl = form.elements.no; const hint = el.querySelector('#mv-hint');
      let auto = false;
      const check = () => {
        const cid = realCab(sel.value); const n = parseInt(normDigits(noEl.value), 10);
        const ex = cid && n ? S.connsOf(cid).find((c) => c.no === n && c.id !== sub.connectionId) : null;
        hint.hidden = !ex; hint.textContent = ex ? `الجوزة ${n} موجودة (${S.subsOfConn(ex.id).map((s) => s.name).join('، ')}) — سيصير شريكًا على نفس الجوزة.` : '';
      };
      sel.addEventListener('change', () => { if (sel.value !== here) { noEl.value = S.nextNo(cabPhase(sel.value)); auto = true; } else { noEl.value = conn ? conn.no : ''; auto = false; } check(); });
      noEl.addEventListener('input', () => { auto = false; check(); });
      check();
    },
  });
  return w;
}
const forms = {};
forms.phone = (fd, form) => {
  const id = form.dataset.id; const sub = S.ix().sub.get(id); if (!sub) return closeSheet();
  const phone = normDigits((fd.get('phone') || '').trim());
  S.upd('subscribers', id, { phone });
  S.logAct(`${phone ? 'تعديل رقم هاتف' : 'حذف رقم هاتف'}: ${sub.name}`, id, 'sub');
  closeSheet(); toast(phone ? 'تم حفظ الرقم' : 'تم حذف الرقم');
};
forms.move = (fd, form) => {
  const id = form.dataset.id; const sub = S.ix().sub.get(id); if (!sub) return closeSheet();
  const raw = fd.get('cab'); const cabId = String(raw).startsWith('loose:') ? S.looseCabinet(String(raw).slice(6)).id : raw;
  const no = parseInt(normDigits(fd.get('no') || ''), 10) || undefined;
  const c = S.moveSubscriber(id, cabId, no);
  closeSheet();
  toast(c ? `تم نقل ${sub.name} — ${S.pathText(S.ix().sub.get(id))} (جوزة ${c.no})` : 'تعذّر النقل');
};
forms.sub = (fd, form) => {
  const name = (fd.get('name') || '').trim();
  const ampMode = fd.get('ampmode') || '';
  const amps = ampMode ? 0 : parseNum(fd.get('amps'));
  if (!name) return toast('اكتب اسم المشترك');
  if (!ampMode && !(amps > 0)) return toast('اكتب عدد الأمبيرات');
  const startYM = ymOf(fd.get('sy'), fd.get('sm'));
  const { y: sY, m: sM } = ymParse(startYM); const startDay = Math.min(Math.max(1, parseInt(normDigits(fd.get('sd') || '1'), 10) || 1), new Date(sY, sM, 0).getDate());
  const phone = (fd.get('phone') || '').trim();
  const subId = form.dataset.sub; const connId = form.dataset.conn;
  const obKind = !subId && SY.can('debts') ? (fd.get('obk') || '') : ''; const obAmt = obKind ? parseNum(fd.get('obamt')) : 0;
  if (obKind && !(obAmt > 0)) return toast('اكتب مبلغ «نطلبه / يطلبنا»');
  if (subId) {
    const old = S.ix().sub.get(subId); const from = old ? old.amps : amps;
    S.upd('subscribers', subId, { name, amps, ampMode, photo:form.portrait, phone, startYM, startDay, ampType: (fd.get('atype') || '').trim() });
    if (from !== amps && from > 0 && amps > 0) S.addAmpsNote({ subId, from, to: amps, auto: true, text: (fd.get('areason') || '').trim() }); // تعلية/توطية تُحفظ تلقائيًا في الملاحظات الخاصة
    S.logAct(`تعديل مشترك: ${name}`, subId, 'sub');
    toast('تم الحفظ');
  } else {
    const raw = fd.get('cab') || form.dataset.cab;
    const cabinetId = String(raw).startsWith('loose:') ? S.looseCabinet(String(raw).slice(6)).id : raw;
    const no = parseInt(normDigits(fd.get('no') || ''), 10) || undefined;
    const ex = connId ? null : S.connsOf(cabinetId).find((c) => c.no === no);
    const sub = S.addSubscriber({ name, amps, phone, startYM, startDay, cabinetId, connectionId: connId || ex?.id, no, ampType: (fd.get('atype') || '').trim(), ampMode });
    S.upd('subscribers', sub.id, {photo:form.portrait});
    const sn = (fd.get('snote') || '').trim(); if (sn) { S.add('notes', { type: 'other', text: sn, subId: sub.id, done: false }); S.logAct(`أضاف ملاحظة: ${sn.length > 70 ? sn.slice(0, 70) + '…' : sn}`, sub.id, 'note'); }
    if (obKind) S.addDebtEntry({ subId: sub.id, kind: obKind, amount: Math.round(obAmt), note: 'رصيد سابق عند الإضافة' });
    // الشهر الأول مدفوع مقدّمًا: نسجّل استلامه الآن (الشهر الحالي فقط)
    let rid;
    if (fd.get('prepay') !== null && startYM === ymNow() && S.dueOf(sub) > 0) { const prev = S.payMonths(sub.id, [startYM]); rid = prev && prev.__receipt; }
    toast(`${connId || ex ? 'أُضيف الشريك على نفس الجوزة' : 'تمت إضافة المشترك'}${rid ? ' واستُلم الشهر الأول' : ''}`, rid ? { extra: printExtra(rid), snd: 'added' } : { snd: 'added' });
  }
  closeSheet();
};

/* ───────── استيراد مشترك سابق (أشهر سابقة بأمبيرات وأيام لكل شهر) ───────── */
export function importSheet({ subId } = {}) {
  const cabs = allCabinets();
  if (!cabs.length) { toast('أنشئ كابينة أولًا'); return; }
  const canPay = SY.can('pay');
  const I0 = S.ix(); const sub0 = subId ? I0.sub.get(subId) : null; if (subId && !sub0) return;
  const conn0 = sub0 ? I0.conn.get(sub0.connectionId) : null;
  const first = (sub0 && cabs.find((x) => x.c.id === conn0?.cabinetId)) || cabs[0];
  const monthsOf = (ym) => ymRange(ym, ymNow());
  const w = openSheet(`<form data-form="impsub" data-sub="${subId || ''}" data-cab="${first.c.id}">
    <h3 class="sh-title">${sub0 ? 'تعديل مشترك سابق' : 'استيراد مشترك سابق'}</h3>
    <p class="muted pad-b">${sub0 ? 'عدّل أي بيان للمشترك أو لأشهره السابقة.' : 'أدخل بيانات المشترك ثم حدّد لكل شهر سابق: أمبيراته وأيامه المطلوبة وهل سُدِّد.'}</p>
    <label class="field"><span>الموقع</span><select name="cab">${cabs.map(({ g, p, c }) => `<option value="${c.id}" ${c.id === first.c.id ? 'selected' : ''}>${esc(shortGen(g.name))} › ${esc(shortPhase(p.name))} › ${esc(c.name)}</option>`).join('')}</select></label>
    <label class="field"><span>الاسم الرباعي</span><input name="name" value="${esc(sub0?.name || '')}" autocomplete="off" required></label>
    <div class="two">
      <label class="field"><span>الأمبيرات</span><input name="amps" inputmode="decimal" value="${sub0 ? fmtNum(sub0.amps || 1) : '1'}" autocomplete="off"></label>
      <label class="field"><span>رقم الجوزة</span><input name="no" inputmode="numeric" value="${sub0 ? conn0?.no ?? '' : S.nextNo(cabPhase(first.c.id)) || ''}" ${sub0 ? '' : 'data-auto="1"'} autocomplete="off"></label>
    </div>
    <p class="hint good" id="no-hint" hidden></p>
    <label class="field"><span>الهاتف (اختياري)</span><input name="phone" value="${esc(sub0?.phone || '')}" inputmode="tel" autocomplete="off"></label>
    <label class="field"><span>${icon('note')}${sub0 ? 'ملاحظة جديدة (اختياري)' : 'ملاحظة (اختياري)'}</span><textarea name="snote" rows="2" placeholder="اكتب ما تشاء: مثال: الجوزة عاطلة…"></textarea></label>
    <div class="field"><span>الحساب يبدأ من</span>${monthSel(sub0 ? sub0.startYM : ymAdd(ymNow(), -2), sub0 ? sub0.startDay || 1 : 1)}</div>
    <div class="imp-bar"><b>الأشهر السابقة</b>${canPay ? '<span><button type="button" class="chip due" data-iall="1">الكل مسدد</button><button type="button" class="chip due" data-iall="0">الكل غير مسدد</button></span>' : ''}</div>
    <div id="imp-rows"></div>
    <div class="card imp-sum" id="imp-sum"></div>
    <button class="btn primary block lg" type="submit">${icon('check')}${sub0 ? 'حفظ التعديلات' : 'إضافة المشترك وأشهره'}</button>
  </form>`, {
    tall: true,
    onMount: (el) => {
      const form = el.querySelector('form'); const rowsEl = el.querySelector('#imp-rows'); const sumEl = el.querySelector('#imp-sum');
      const noEl = form.elements.no; const hint = el.querySelector('#no-hint');
      const st = {}; // ym ← {a, d, p, L} (نص الأمبيرات ونص الأيام ومسدد؟ ومقفل بوصل حقيقي؟)
      const canDebt = SY.can('debts');
      if (sub0) {
        for (const d of S.live('debts')) if (d.subId === sub0.id && d.imp && d.ym && (d.kind === 'debt' || d.kind === 'credit')) { const o = (st[d.ym] = st[d.ym] || {}); o.k = d.kind; o.m = String(d.amount); }
        for (const [ym, why] of Object.entries(sub0.nonsub || {})) st[ym] = { ...(st[ym] || {}), n: true, nr: why || '' };
        for (const ym of Object.keys({ ...(sub0.ampsBy || {}), ...(sub0.daysBy || {}) })) st[ym] = { ...(st[ym] || {}), a: sub0.ampsBy?.[ym] ? String(sub0.ampsBy[ym]) : '', d: sub0.daysBy?.[ym] ? String(sub0.daysBy[ym]) : '' };
        for (const ym of ymRange(sub0.startYM, ymNow())) { const r = S.rec(sub0.id, ym); if (r && (r.paid || 0) > 0) { const o = (st[ym] = st[ym] || {}); o.p = (r.paid || 0) >= (r.due || 0); o.L = !r.imp; o.a = o.L ? String(S.ampsFor(sub0, ym)) : o.a; o.d = o.L ? (S.billDays(sub0, ym) < S.daysIn(ym) ? String(S.billDays(sub0, ym)) : '') : o.d; } }
      }
      const mainAmps = () => parseNum(form.elements.amps.value) || 0;
      const genId = () => { const c = cabs.find((x) => x.c.id === form.elements.cab.value); return c ? c.g.id : null; };
      const startYM = () => ymOf(form.elements.sy.value, form.elements.sm.value);
      const rowVals = (ym) => {
        const r = st[ym] || {}; const n = S.daysIn(ym);
        const amps = parseNum(r.a) > 0 ? parseNum(r.a) : mainAmps();
        let days = parseInt(normDigits(r.d || ''), 10) || 0; if (days >= n || days < 0) days = 0;
        const ns = !!r.n && !r.L;
        const dk = !ns && canDebt && (r.k === 'debt' || r.k === 'credit') ? r.k : '';
        return { ym, amps, days, paid: !ns && !!r.p && (canPay || !!r.L), n, locked: !!r.L, dk, da: dk ? parseNum(r.m) || 0 : 0, ns, nr: ns ? (r.nr || '').trim() : '' };
      };
      const amtOf = (v) => { const price = S.priceFor(v.ym, genId()); return { price, due: S.calcDue(v.amps, price, v.days || v.n, v.n) }; };
      const upSum = () => {
        let paid = 0; let owe = 0; let nop = 0;
        for (const ym of monthsOf(startYM())) { const v = rowVals(ym); if (v.ns) continue; const a = amtOf(v); if (!(a.price > 0)) { nop++; continue; } if (v.paid) paid += a.due; else owe += a.due; }
        sumEl.innerHTML = `<div class="kv"><span>مسدد (يُسجَّل بلا وصل)</span><b>${money(paid)}</b></div><div class="kv"><span>المتبقي عليه</span><b class="owe">${money(owe)}</b></div>${nop ? `<p class="hint">${nop} شهر بلا تسعيرة محددة (لا يُحتسب عليه شيء).</p>` : ''}`;
      };
      const upRow = (ym) => {
        const r = rowsEl.querySelector(`[data-ym="${ym}"]`); if (!r) return;
        const v = rowVals(ym); const a = amtOf(v);
        r.querySelector('[data-amt]').textContent = v.ns ? 'غير مشترك' : a.price > 0 ? money(a.due) : 'بلا تسعيرة';
        r.classList.toggle('paid', v.paid); r.classList.toggle('ns', v.ns);
        const b = r.querySelector('[data-ip]'); if (b) b.textContent = v.paid ? 'مسدد ✓' : 'غير مسدد';
        const mi = r.querySelector('[data-im]'); if (mi) { mi.hidden = !v.dk && !(st[ym] && st[ym].k); }
        const hd = r.querySelector('[data-dhint]'); if (hd) hd.textContent = v.locked ? 'مسدد بوصل — لا يُعدَّل من هنا' : v.days ? `${fmtNum(v.days)} من ${fmtNum(v.n)} يومًا` : `الشهر كامل (${fmtNum(v.n)} يومًا)`;
      };
      const draw = () => {
        rowsEl.innerHTML = monthsOf(startYM()).map((ym) => {
          const r = st[ym] || {}; const n = S.daysIn(ym);
          return `<div class="imp-r" data-ym="${ym}"><div class="imp-h"><b>${esc(ymLabel(ym))}</b><span class="imp-amt" data-amt></span></div>
            <div class="imp-f"><label><small>الأمبيرات</small><input data-ia inputmode="decimal" value="${esc(r.a || '')}" placeholder="${fmtNum(mainAmps())}" autocomplete="off" ${r.L ? 'disabled' : ''}></label>
            <label><small>الأيام المطلوبة</small><input data-id inputmode="numeric" value="${esc(r.d || '')}" placeholder="${fmtNum(n)}" autocomplete="off" ${r.L ? 'disabled' : ''} max="${n}"></label>
            ${canPay || r.L ? `<button type="button" class="chip due imp-pd" data-ip ${r.L ? 'disabled' : ''}></button>` : ''}</div>
            <small class="muted" data-dhint></small>
            <div class="imp-x imp-ns"><label class="imp-ck"><input type="checkbox" data-ins ${r.n ? 'checked' : ''} ${r.L ? 'disabled' : ''}><span>غير مشترك</span></label><input data-inr placeholder="سبب عدم الاشتراك (اختياري)" value="${esc(r.nr || '')}" autocomplete="off" ${r.n && !r.L ? '' : 'hidden'}></div>
            ${canDebt ? `<div class="imp-x"><label class="imp-ck"><input type="checkbox" data-ik="debt" ${r.k === 'debt' ? 'checked' : ''}><span>نطلبه</span></label><label class="imp-ck"><input type="checkbox" data-ik="credit" ${r.k === 'credit' ? 'checked' : ''}><span>يطلبنا</span></label><input data-im data-money inputmode="decimal" value="${esc(r.m || '')}" placeholder="المبلغ (د.ع)" autocomplete="off" ${r.k ? '' : 'hidden'}></div>` : ''}</div>`;
        }).join('');
        applyDigits(rowsEl);
        monthsOf(startYM()).forEach(upRow); upSum();
      };
      const refresh = () => { monthsOf(startYM()).forEach(upRow); upSum(); };
      rowsEl.addEventListener('input', (e) => {
        const r = e.target.closest('[data-ym]'); if (!r) return; const o = (st[r.dataset.ym] = st[r.dataset.ym] || {});
        if (e.target.matches('[data-ia]')) o.a = e.target.value; else if (e.target.matches('[data-id]')) o.d = e.target.value; else if (e.target.matches('[data-im]')) o.m = e.target.value; else if (e.target.matches('[data-inr]')) o.nr = e.target.value;
        upRow(r.dataset.ym); upSum();
      });
      rowsEl.addEventListener('change', (e) => {
        const ns = e.target.closest('[data-ins]');
        if (ns) { const r0 = ns.closest('[data-ym]'); const o0 = (st[r0.dataset.ym] = st[r0.dataset.ym] || {}); o0.n = ns.checked; const ri = r0.querySelector('[data-inr]'); ri.hidden = !ns.checked; if (ns.checked) ri.focus(); upRow(r0.dataset.ym); upSum(); return; }
        const c = e.target.closest('[data-ik]'); if (!c) return; const r = c.closest('[data-ym]'); const o = (st[r.dataset.ym] = st[r.dataset.ym] || {});
        r.querySelectorAll('[data-ik]').forEach((x) => { if (x !== c) x.checked = false; });
        o.k = c.checked ? c.dataset.ik : ''; upRow(r.dataset.ym);
        const mi = r.querySelector('[data-im]'); if (c.checked && mi) { mi.hidden = false; mi.focus(); }
      });
      rowsEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-ip]'); if (!b) return; const r = b.closest('[data-ym]');
        const o = (st[r.dataset.ym] = st[r.dataset.ym] || {}); o.p = !o.p; upRow(r.dataset.ym); upSum();
      });
      el.querySelectorAll('[data-iall]').forEach((b) => { b.onclick = () => { monthsOf(startYM()).forEach((ym) => { (st[ym] = st[ym] || {}).p = b.dataset.iall === '1'; }); refresh(); }; });
      ['sy', 'sm'].forEach((n) => form.elements[n].addEventListener('change', draw));
      form.elements.amps.addEventListener('input', () => { rowsEl.querySelectorAll('[data-ia]').forEach((i) => { i.placeholder = fmtNum(mainAmps()); }); refresh(); });
      form.elements.cab.addEventListener('change', () => { if (noEl.dataset.auto === '1' || !noEl.value.trim()) { noEl.value = S.nextNo(cabPhase(form.elements.cab.value)); noEl.dataset.auto = '1'; } check(); refresh(); });
      const check = () => {
        const cid = realCab(form.elements.cab.value); const n = parseInt(normDigits(noEl.value), 10);
        let ex = cid ? S.connsOf(cid).find((c) => c.no === n) : null; if (ex && sub0 && ex.id === sub0.connectionId) ex = null;
        hint.hidden = !ex; hint.textContent = ex ? `الجوزة ${n} موجودة (${S.subsOfConn(ex.id).map((x) => x.name).join('، ')}) — سيُضاف كشريك على نفس الجوزة.` : '';
      };
      noEl.addEventListener('input', () => { noEl.dataset.auto = ''; check(); });
      form._rows = () => monthsOf(startYM()).map(rowVals);
      form._bad = () => { const b = monthsOf(startYM()).map(rowVals).find((v) => !v.ns && (st[v.ym] && st[v.ym].k) && canDebt && !(v.da > 0)); return b ? b.ym : ''; };
      if (sub0) check();
      draw();
    },
  });
  return w;
}
// اختيار المشترك المستورد لتعديله
function importedPicker() {
  // كل مشتركي البرنامج، الأحدث إضافةً في الأعلى
  const imp = new Set(S.importedSubs().map((x) => x.id));
  const list = S.allSubs().filter((x) => !x.deleted).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  if (!list.length) { toast('لا يوجد مشتركون بعد'); return; }
  const w = openSheet(`<div><h3 class="sh-title">تعديل مشترك سابق</h3>
    <label class="field"><span>بحث</span><input id="ip-q" placeholder="اكتب الاسم" autocomplete="off"></label>
    <div id="ip-list"></div></div>`, { tall: true, onMount: (el) => {
    const box = el.querySelector('#ip-list'); const q = el.querySelector('#ip-q');
    const draw = () => {
      const t = q.value.trim(); const rows = list.filter((x) => !t || x.name.includes(t));
      box.innerHTML = rows.length ? rows.map((x) => `<button type="button" class="set" data-ip-pick="${x.id}"><div class="grow"><b>${esc(x.name)}</b><small>${imp.has(x.id) ? 'مستورد · ' : ''}${esc(S.pathText(x))} · ${fmtNum(x.amps)} أمبير · من ${esc(ymLabel(x.startYM))}</small></div>${icon('next', 'chev')}</button>`).join('') : '<p class="muted">لا نتائج</p>';
      applyDigits(box);
    };
    q.addEventListener('input', draw); draw();
    box.addEventListener('click', (e) => { const b = e.target.closest('[data-ip-pick]'); if (!b) return; closeSheet(); setTimeout(() => importSheet({ subId: b.dataset.ipPick }), 230); });
  } });
  return w;
}
forms.impsub = (fd, form) => {
  const name = (fd.get('name') || '').trim(); const amps = parseNum(fd.get('amps'));
  if (!name) return toast('اكتب اسم المشترك');
  if (!(amps > 0)) return toast('اكتب عدد الأمبيرات');
  const startYM = ymOf(fd.get('sy'), fd.get('sm'));
  const { y: sY, m: sM } = ymParse(startYM); const startDay = Math.min(Math.max(1, parseInt(normDigits(fd.get('sd') || '1'), 10) || 1), new Date(sY, sM, 0).getDate());
  const raw = fd.get('cab') || form.dataset.cab;
  const cabinetId = String(raw).startsWith('loose:') ? S.looseCabinet(String(raw).slice(6)).id : raw;
  const no = parseInt(normDigits(fd.get('no') || ''), 10) || undefined;
  const phone = (fd.get('phone') || '').trim();
  const badYm = form._bad ? form._bad() : '';
  if (badYm) return toast(`اكتب مبلغ «نطلبه/يطلبنا» لشهر ${ymLabel(badYm)}`);
  const allRows = form._rows ? form._rows() : [];
  const rows = allRows.map((r) => ({ ym: r.ym, amps: r.amps, days: r.days, paid: r.paid, ns: r.ns, nr: r.nr }));
  const dRows = allRows.map((r) => ({ ym: r.ym, dk: r.dk, da: r.da }));
  const editId = form.dataset.sub;
  if (editId) {
    const old = S.ix().sub.get(editId); if (!old) return;
    S.upd('subscribers', editId, { name, amps, phone, startYM, startDay });
    const conn = S.ix().conn.get(old.connectionId);
    if (!conn || conn.cabinetId !== cabinetId || (no && conn.no !== no)) S.moveSubscriber(editId, cabinetId, no);
    const paid = S.importMonths(editId, rows); if (SY.can('debts')) S.importDebts(editId, dRows);
    const sn = (fd.get('snote') || '').trim(); if (sn) { S.add('notes', { type: 'other', text: sn, subId: editId, done: false }); S.logAct(`أضاف ملاحظة: ${sn.length > 70 ? sn.slice(0, 70) + '…' : sn}`, editId, 'note'); }
    S.logAct(`تعديل مشترك سابق: ${name}`, editId, 'sub');
    toast(`تم الحفظ${paid ? ` (${paid} شهرًا مسددًا)` : ''}`);
    closeSheet(); return;
  }
  const ex = S.connsOf(cabinetId).find((c) => c.no === no);
  const sub = S.addSubscriber({ name, amps, phone, startYM, startDay, cabinetId, connectionId: ex?.id, no });
  const paid = S.importMonths(sub.id, rows); if (SY.can('debts')) S.importDebts(sub.id, dRows);
  const sn = (fd.get('snote') || '').trim(); if (sn) { S.add('notes', { type: 'other', text: sn, subId: sub.id, done: false }); S.logAct(`أضاف ملاحظة: ${sn.length > 70 ? sn.slice(0, 70) + '…' : sn}`, sub.id, 'note'); }
  S.logAct(`استيراد مشترك سابق: ${name} (${rows.length} شهرًا${paid ? `، ${paid} مسدد` : ''})`, sub.id, 'sub');
  toast(`تمت الإضافة${paid ? ` وتسجيل ${paid} شهرًا مسددًا` : ''}`, { snd: 'added' });
  closeSheet();
};

/* ───────── الدفع ───────── */
export function paySheet(subId, preYm) {
  const s = S.ix().sub.get(subId);
  if (!s) return;
  const unpaid = S.unpaidMonths(s);
  // الأشهر المقدّمة: فقط ما حُدِّدت تسعيرته (التسعير يدوي لكل شهر)
  const future = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => ymAdd(ymNow(), i)).filter((m) => S.monthState(s, m) !== 'paid' && S.dueOf(s, m) > 0);
  const months = [...unpaid, ...future];
  const billable = (m) => S.monthDue(s, m) > 0;
  const noPrice = months.filter((m) => !billable(m));
  const due = S.dueOf(s);
  const first = preYm && months.includes(preYm) && billable(preYm) ? preYm : months.find(billable);
  const chip = (m) => {
    if (!billable(m)) return `<label class="mchip nopr"><input type="checkbox" name="np" value="${m}" disabled><span>${esc(ymLabel(m))}<small>بلا تسعيرة</small></span></label>`;
    const part = S.monthState(s, m) === 'partial';
    const tag = part ? `<small>متبقي ${fmtNum(S.remainOf(s, m))}</small>` : unpaid.includes(m) ? '' : '<small>مقدّم</small>';
    return `<label class="mchip ${unpaid.includes(m) ? 'late' : ''}"><input type="checkbox" name="ym" value="${m}" ${m === first ? 'checked' : ''}><span>${esc(ymLabel(m))}${tag}</span></label>`;
  };
  const hasBillable = months.some(billable);
  const credit = S.creditOf(subId); // «له علينا»: يُخصم تلقائيًا من المطلوب
  const w = openSheet(`<form data-form="pay" data-id="${subId}">
    <h3 class="sh-title">تسجيل دفعة</h3>
    <div class="who">${subscriberAvatar(s)}<div class="grow"><b>${esc(s.name)}</b><small>${fmtNum(s.amps)} أمبير${due ? ' · ' + money(due) + ' شهريًا' : ''}</small></div></div>
    ${noPrice.length ? `<div class="banner warn">${icon('alert')}<span>${noPrice.length} ${noPrice.length > 2 ? 'أشهر' : 'شهر'} ليس لها تسعيرة محددة فلا يمكن تسديدها (تظهر معطّلة). ${SY.isManager() ? 'حدّدها من «المزيد ← التسعيرات».' : 'راجع المدير ليحددها.'}</span></div>` : ''}
    ${hasBillable ? `<input type="hidden" name="mode" value="full"><div class="seg" role="tablist"><button type="button" class="on" data-mode="full">كامل</button><button type="button" data-mode="part">غير كامل</button><button type="button" data-mode="disc">خصم</button></div>
    <label class="field"><span id="pay-amt-l">المبلغ المستلم (${CUR})</span><input name="amount" id="pay-amt" data-money inputmode="decimal" autocomplete="off" readonly></label>
    <label class="field" id="disc-f" hidden><span>المبلغ المخصوم (${CUR}) — مسامحة لا تُسجَّل دينًا</span><input name="disc" id="pay-disc" data-money inputmode="decimal" autocomplete="off"></label>
    <p class="hint" id="mode-hint" style="margin-top:-6px"></p>
    ${credit > 0 ? `<label class="permrow credit-row" style="border-top:0"><input type="checkbox" name="usecr" checked><span class="sw"></span><div class="grow"><b class="blue">خصم «له علينا» ${money(credit)}</b><small>يُكمل نقص المبلغ المستلم ويُخصم من رصيده</small></div></label>` : ''}` : ''}
    <div class="field"><span>الأشهر المشمولة</span>
      <div class="mchips">${months.map(chip).join('')}</div>
      ${unpaid.filter(billable).length > 1 ? `<button type="button" class="link" data-all>تحديد كل المتأخر (${unpaid.filter(billable).length})</button>` : ''}
    </div>
    ${hasBillable ? `<div class="total"><span id="pay-rest-l">المطلوب للأشهر المحددة</span><b id="pay-total">${money(due)}</b></div>` : ''}
    ${hasBillable && unpaid.length && !s.ampMode && SY.can('subs') ? `<details class="adv"><summary>${icon('bolt')}تعديل أمبيرات الأشهر</summary><p class="hint">لكل شهر عدد أمبيراته (يغيّر مستحق ذلك الشهر فقط).</p>${unpaid.filter(billable).map((m) => `<label class="field mamps"><span>${esc(ymLabel(m))} <small data-mdue="${m}">${money(S.monthDue(s, m))}</small></span><input data-mamps="${m}" inputmode="decimal" value="${S.ampsFor(s, m)}" autocomplete="off"></label>`).join('')}<button type="button" class="btn soft block" data-mamps-save>${icon('check')}حفظ</button></details>` : ''}
    <button class="btn primary block lg" type="submit" ${hasBillable ? '' : 'disabled'}>${icon('check')}${autoWillPrint() ? 'تسجيل وطباعة' : 'تسجيل الدفعة'}</button>
  </form>`, {
    onMount: (el) => {
      const form = el.querySelector('form');
      const amt = form.querySelector('#pay-amt');
      const boxes = () => [...form.querySelectorAll('input[name=ym]')];
      const checked = () => boxes().filter((i) => i.checked).map((i) => i.value);
      const need = () => S.totalRemain(subId, checked());
      const useCr = () => !!(form.elements.usecr && form.elements.usecr.checked);
      let mode = 'full';
      const discV = () => (mode === 'disc' ? Math.min(Math.max(0, parseNum(form.elements.disc.value)), need()) : 0);
      const cashNeed = () => Math.max(0, need() - (useCr() ? credit : 0) - discV());
      const show = () => {
        const n = checked().length;
        form.querySelector('button[type=submit]').disabled = !n;
        if (!amt) return;
        const total = need(); const got = parseNum(amt.value);
        const dv = discV(); const cu = useCr() ? Math.min(credit, Math.max(0, total - got - dv)) : 0; // ما سيُخصم من «له علينا»
        const L = el.querySelector('#pay-rest-l'); const T = el.querySelector('#pay-total');
        if ((got > 0 || cu > 0 || dv > 0) && got + cu + dv < total) { L.textContent = 'سيتبقى عليه'; T.textContent = `${fmtNum(total - got - cu - dv)} ${CUR}`; T.className = 'bad'; }
        else if (got + dv > total) { L.textContent = 'المبلغ أكبر من كل الأشهر المتاحة'; T.textContent = `${fmtNum(total)} ${CUR}`; T.className = 'bad'; }
        else { L.textContent = cu > 0 || dv > 0 ? `المطلوب${cu > 0 ? ` (منه ${fmtNum(cu)} من «له علينا»)` : ''}${dv > 0 ? ` (خصم ${fmtNum(dv)})` : ''}` : 'المطلوب للأشهر المحددة'; T.textContent = `${fmtNum(total)} ${CUR}`; T.className = ''; }
      };
      // توزيع المبلغ: نحدّد الأشهر بالترتيب (المتأخر أولًا ثم المقدّم) حتى يُستنفد المبلغ
      const autoFill = (amount) => {
        let left = amount + (useCr() ? credit : 0); const sel = new Set();
        for (const m of months) { if (left <= 0) break; const r = S.remainOf(s, m); if (!billable(m) || r <= 0) continue; sel.add(m); left -= r; }
        boxes().forEach((b) => { b.checked = sel.has(b.value); });
      };
      const reset = () => { if (amt) { amt.value = cashNeed() || ''; refreshWords(amt); } show(); };
      form.addEventListener('change', (e) => { if (e.target.name === 'ym' || e.target.name === 'usecr') reset(); });
      if (amt) amt.addEventListener('input', () => { if (mode !== 'part') return; const v = parseNum(amt.value); if (v > 0) autoFill(v); show(); });
      const HINT = { full: 'يُسدَّد كامل المطلوب للأشهر المحددة ويُطبع الوصل.', part: 'اكتب المبلغ المستلم فقط، والباقي يبقى دينًا عليه (يظهر في متأخراته).', disc: 'اكتب المبلغ المخصوم: يُسدَّد الباقي ويُغلق الشهر بلا دين، ويُجمع الخصم في الرئيسية.' };
      const setMode = (m) => {
        mode = m; form.elements.mode.value = m;
        form.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
        form.querySelector('#disc-f').hidden = m !== 'disc'; if (m !== 'disc') form.elements.disc.value = '';
        amt.readOnly = m !== 'part'; form.querySelector('#mode-hint').textContent = HINT[m];
        reset(); if (m === 'part') amt.focus(); else if (m === 'disc') form.elements.disc.focus();
      };
      form.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => setMode(b.dataset.mode); });
      if (form.elements.disc) form.elements.disc.addEventListener('input', () => reset());
      form.querySelectorAll('[data-mamps]').forEach((i) => { i.addEventListener('change', () => {
        const v = parseNum(i.value); const ym = i.dataset.mamps;
        if (v > 0) S.setMonthAmps(subId, ym, v);
        i.value = S.ampsFor(s, ym); const d = form.querySelector(`[data-mdue="${ym}"]`); if (d) d.textContent = money(S.monthDue(s, ym)); reset();
      }); });
      const msave = form.querySelector('[data-mamps-save]');
      if (msave) msave.onclick = () => { form.querySelectorAll('[data-mamps]').forEach((i) => i.dispatchEvent(new Event('change'))); toast('تم حفظ الأمبيرات'); };
      if (amt) form.querySelector('#mode-hint').textContent = HINT.full;
      const all = form.querySelector('[data-all]');
      if (all) all.onclick = () => { unpaid.filter(billable).forEach((m) => { form.querySelector(`input[value="${m}"]`).checked = true; }); reset(); };
      reset();
    },
  });
  return w;
}
forms.pay = (fd, form) => {
  const yms = fd.getAll('ym');
  if (!yms.length) return toast('اختر شهرًا واحدًا على الأقل');
  const id = form.dataset.id;
  const sub = S.ix().sub.get(id);
  const total = S.totalRemain(id, yms);
  const amount = parseNum(fd.get('amount'));
  const useCr = fd.get('usecr') !== null;
  const disc = fd.get('mode') === 'disc' ? parseNum(fd.get('disc')) : 0;
  if (fd.get('mode') === 'disc' && !(disc > 0)) return toast('اكتب المبلغ المخصوم');
  if (disc > total) return toast(`الخصم أكبر من المطلوب (${fmtNum(total)})`);
  if (!(amount > 0) && !((useCr ? S.creditOf(id) : 0) + disc >= total && total > 0)) return toast('اكتب المبلغ المستلم');
  if (amount + disc > total) return toast(`المبلغ أكبر من المطلوب لكل الأشهر المتاحة (${fmtNum(total)})`);
  const r = S.payAmount(id, yms, amount, useCr, disc);
  if (!r) return toast(noPriceMsg(yms[0]));
  closeSheet();
  const cn = (r.credit ? ` + له علينا ${fmtNum(r.credit)}` : '') + (r.disc ? ` + خصم ${fmtNum(r.disc)}` : '');
  toast(r.short ? `استلمت ${fmtNum(r.total)}${cn} — يتبقى ${fmtNum(r.short)}` : `تم استلام ${fmtNum(r.total)}${cn} — ${sub.name}`, { undo: () => S.restoreRecords(r.prev), extra: printExtra(r.receipt.id, autoWillPrint()), snd: 'pay' });
  autoPrintReceipt(r.receipt.id); // وصل واحد لكل الأشهر، بنفس مسار بقية التسديدات
};
// نص إضافي للتوست عند خصم «له علينا» أثناء التسديد
const crNote = (prev) => { const i = S.payInfo(prev); return i.credit ? ` (استُلم ${fmtNum(i.cash)} + له علينا ${fmtNum(i.credit)})` : ''; };
function quickPay(subId) {
  const s = S.ix().sub.get(subId);
  const d = S.debtOf(s);
  if (!d.months.length) { if (d.noPrice.length) return toast(noPriceMsg(d.noPrice[0])); return paySheet(subId); }
  if (d.months.length === 1 && S.monthState(s, d.months[0]) === 'unpaid') {
    const prev = S.payMonths(subId, d.months);
    if (!prev) return toast(noPriceMsg(d.months[0]));
    toast(`تم تسديد ${ymLabel(d.months[0])} — ${s.name}${crNote(prev)}`, { undo: () => S.restoreRecords(prev), extra: printExtra(prev.__receipt, autoWillPrint()), snd: 'pay' });
    autoPrintReceipt(prev.__receipt);
  } else paySheet(subId);
}

/* ───────── الديون ───────── */
const DEBT_TITLES = { debt: 'مطلوب', payment: 'تسديد من الدين', credit: 'يطلب', refund: 'سدّدنا للمشترك' };
export function debtSheet({ subId, kind }) {
  const s = S.ix().sub.get(subId);
  if (!s) return;
  const bal = S.manualBalance(subId);
  const cur = bal >= 0 ? `الدين المسجّل الحالي ${money(bal)}` : `له علينا ${money(-bal)}`;
  const pre = kind === 'payment' ? Math.max(0, bal) : kind === 'refund' ? Math.max(0, -bal) : '';
  const ph = { debt: 'مثال: رصيد قديم، سلفة…', payment: 'اختياري', credit: 'مثال: دفع زيادة، طلب إرجاع…', refund: 'اختياري' }[kind];
  openSheet(`<form data-form="debt" data-id="${subId}" data-kind="${kind}">
    <h3 class="sh-title">${DEBT_TITLES[kind]}</h3>
    <div class="who">${subscriberAvatar(s)}<div class="grow"><b>${esc(s.name)}</b><small>${cur}</small></div></div>
    <label class="field"><span>المبلغ (${CUR})</span><input name="amount" data-money inputmode="decimal" value="${pre}" autocomplete="off" required autofocus></label>
    <label class="field"><span>السبب / ملاحظة</span><input name="note" placeholder="${ph}" autocomplete="off"></label>
    <button class="btn ${kind === 'debt' ? 'danger' : 'primary'} block lg" type="submit">حفظ</button>
  </form>`);
}
forms.debt = (fd, form) => {
  const amount = parseNum(fd.get('amount'));
  if (!(amount > 0)) return toast('اكتب المبلغ');
  S.addDebtEntry({ subId: form.dataset.id, kind: form.dataset.kind, amount, note: (fd.get('note') || '').trim() });
  closeSheet();
  toast('تم الحفظ');
};
/* ───────── تحويل دين من مشترك إلى آخر ───────── */
function transferStart(fromId) {
  if (!(SY.can('debts') && SY.can('pay') && SY.can('subs'))) return toast('تحويل الدين يحتاج صلاحيات الديون والتسديد والمشتركين');
  pickSubscriber((to) => { if (to.id === fromId) return toast('اختر مشتركًا آخر'); transferSheet(fromId, to.id); }, 'حوّل الدين إلى من؟');
}
function transferSheet(fromId, toId) {
  const A = S.ix().sub.get(fromId); const B = S.ix().sub.get(toId); if (!A || !B) return;
  const bal = Math.max(0, S.manualBalance(fromId));
  const now = ymNow(); const startI = A.startYM || now;
  const yms = ymRange(startI, ymAdd(now, 12)).filter((m) => ['unpaid', 'partial', 'paid'].includes(S.monthState(A, m)));
  const amt = (m) => { const k = S.monthState(A, m); return k === 'paid' ? S.paidOf(fromId, m) : k === 'partial' ? S.remainOf(A, m) : S.monthDue(A, m); };
  const chip = (m) => {
    const k = S.monthState(A, m); const blocked = k === 'paid' && S.rec(toId, m); const a = amt(m);
    if (!(a > 0)) return '';
    const tag = blocked ? 'لدى المستلم قيد' : k === 'paid' ? `مسدد ${fmtNum(a)}` : k === 'partial' ? `ناقص ${fmtNum(a)}` : `مستحق ${fmtNum(a)}`;
    return `<label class="mchip ${k === 'paid' ? '' : 'late'}"><input type="checkbox" name="xm" value="${m}" ${blocked ? 'disabled' : ''}><span>${esc(ymLabel(m))}<small>${tag}</small></span></label>`;
  };
  const chips = yms.map(chip).join('');
  if (!bal && !chips) return toast('لا يوجد دين مسجّل ولا أشهر قابلة للتحويل عند هذا المشترك');
  const w = openSheet(`<form data-form="xfer" data-from="${fromId}" data-to="${toId}">
    <h3 class="sh-title">تحويل دين</h3>
    <div class="who">${subscriberAvatar(A)}<div class="grow"><b>${esc(A.name)}</b><small>من</small></div></div>
    <div class="who">${subscriberAvatar(B)}<div class="grow"><b>${esc(B.name)}</b><small>إلى</small></div></div>
    ${bal ? `<div class="field ob"><span>الدين المسجّل (${money(bal)})</span><div class="imp-x"><label class="imp-ck"><input type="checkbox" name="xd"><span>تحويل مبلغ من الدين المسجّل</span></label><input name="xamt" data-money inputmode="decimal" value="${bal}" placeholder="المبلغ (د.ع)" autocomplete="off" hidden></div></div>` : ''}
    ${chips ? `<div class="field"><span>الأشهر المراد تحويلها</span><div class="mchips">${chips}</div></div>
    <p class="hint">المستحق والناقص يُسجَّل دينًا على المستلم ويُغلق الشهر عند المحوِّل. والمسدد يُنقل شهرًا مسددًا إلى المستلم.</p>` : ''}
    <div class="card imp-sum" id="xf-sum"></div>
    <button class="btn primary block lg" type="submit">${icon('check')}تحويل</button>
  </form>`, {
    tall: true,
    onMount: (el) => {
      const f = el.querySelector('form'); const sum = el.querySelector('#xf-sum');
      const calc = () => {
        const d = f.elements.xd && f.elements.xd.checked ? Math.min(bal, parseNum(f.elements.xamt.value) || 0) : 0;
        let debt = d; let paidMv = 0; let n = 0;
        el.querySelectorAll('input[name="xm"]:checked').forEach((c) => { n++; const k = S.monthState(A, c.value); if (k === 'paid') paidMv += amt(c.value); else debt += amt(c.value); });
        sum.innerHTML = `<div class="kv"><span>يُسجَّل دينًا على ${esc(B.name)}</span><b class="owe">${money(debt)}</b></div>${paidMv ? `<div class="kv"><span>أشهر مسددة تُنقل</span><b>${money(paidMv)}</b></div>` : ''}<div class="kv"><span>عدد الأشهر</span><b>${fmtNum(n)}</b></div>`;
        return { d, n };
      };
      f.addEventListener('change', (e) => { if (e.target.name === 'xd') { f.elements.xamt.hidden = !e.target.checked; if (e.target.checked) f.elements.xamt.focus(); } calc(); });
      f.addEventListener('input', calc); calc();
    },
  });
  return w;
}
// إلغاء تحويل (شهر أو دين مسجّل): يرجع الدين إلى صاحبه ويُحذف من المستلم
async function xferCancel(xid, txt) {
  if (!(SY.can('debts') && SY.can('pay') && SY.can('subs'))) return toast('إلغاء التحويل يحتاج صلاحيات الديون والتسديد والمشتركين');
  if (!(await confirmBox({ title: 'إلغاء تحويل الدين؟', text: txt || 'يرجع الدين إلى صاحبه الأصلي ويُحذف من المشترك الذي حُوِّل إليه.', ok: 'إلغاء التحويل', danger: true }))) return;
  toast(S.cancelTransfer(xid) ? 'أُلغي التحويل ورجع الدين إلى صاحبه' : 'تعذّر إلغاء التحويل');
}
function xferCancelAsk(sub, ym) {
  const v = sub.xfer && sub.xfer[ym]; if (!v) return;
  const to = S.ix().sub.get(v.to);
  return xferCancel(v.id, `شهر ${ymLabel(ym)} حُوّل من «${sub.name}» إلى «${to ? to.name : 'مشترك'}». إلغاء التحويل يرجعه إلى ${sub.name}.`);
}
forms.xfer = async (fd, form) => {
  const fromId = form.dataset.from; const toId = form.dataset.to;
  const A = S.ix().sub.get(fromId); const B = S.ix().sub.get(toId); if (!A || !B) return closeSheet();
  const bal = Math.max(0, S.manualBalance(fromId));
  const amount = fd.get('xd') !== null ? Math.min(bal, Math.round(parseNum(fd.get('xamt')) || 0)) : 0;
  const months = fd.getAll('xm');
  if (fd.get('xd') !== null && !(amount > 0)) return toast('اكتب مبلغ الدين المراد تحويله');
  if (!(amount > 0) && !months.length) return toast('اختر دينًا مسجّلًا أو شهرًا للتحويل');
  if (!(await confirmBox({ title: 'تأكيد تحويل الدين', text: `تحويل ${amount > 0 ? money(amount).replace(/<[^>]*>/g, '') + ' من الدين المسجّل' : ''}${amount > 0 && months.length ? ' و' : ''}${months.length ? months.length + ' شهر' : ''} من «${A.name}» إلى «${B.name}»؟`, ok: 'تحويل' }))) return;
  const r = S.transferDebt({ fromId, toId, amount, months });
  closeAllSheets();
  toast(r ? `تم التحويل إلى ${B.name}${r.skipped ? ` (تعذّر ${r.skipped})` : ''}` : 'تعذّر التحويل');
};
// تصحيح قيد دين/طلب (تعديل المبلغ أو الملاحظة)
function debtEditSheet(id) {
  const e = S.live('debts').find((x) => x.id === id); if (!e) return;
  openSheet(`<form data-form="debt-edit" data-id="${id}">
    <h3 class="sh-title">تصحيح القيد</h3>
    <p class="hint">${esc(DEBT_TITLES[e.kind] || 'دين')} · ${esc(S.ix().sub.get(e.subId)?.name || '')}</p>
    <label class="field"><span>المبلغ (${CUR})</span><input name="amount" data-money inputmode="decimal" value="${e.amount}" autocomplete="off" required autofocus></label>
    <label class="field"><span>السبب / ملاحظة</span><input name="note" value="${esc(e.note || '')}" autocomplete="off"></label>
    <button class="btn primary block lg" type="submit">حفظ التصحيح</button>
  </form>`);
}
forms['debt-edit'] = (fd, form) => {
  const e = S.live('debts').find((x) => x.id === form.dataset.id); if (!e) return closeSheet();
  const amount = parseNum(fd.get('amount')); if (!(amount > 0)) return toast('اكتب المبلغ');
  S.upd('debts', e.id, { amount, note: (fd.get('note') || '').trim() });
  S.logAct(`تصحيح قيد (${DEBT_TITLES[e.kind] || 'دين'}): ${fmtNum(e.amount)} ← ${fmtNum(amount)} — ${S.ix().sub.get(e.subId)?.name || ''}`, e.subId, 'debt');
  closeSheet(); toast('تم التصحيح');
};

/* ───────── الملاحظات ───────── */
export function noteSheet({ subId, connId } = {}) {
  const s = subId ? S.ix().sub.get(subId) : null;
  const w = openSheet(`<form data-form="note" data-sub="${subId || ''}" data-conn="${connId || ''}">
    <h3 class="sh-title">ملاحظة جديدة</h3>
    <input type="hidden" name="type" value="other">
    <label class="field"><span>الملاحظة</span><textarea name="text" rows="4" placeholder="اكتب ما تشاء: مثال: الجوزة عاطلة…" autofocus></textarea></label>
    <div class="field"><span>مرتبطة بـ</span>
      <button type="button" class="pick" data-pick>${icon('link')}<b id="pick-t">${s ? esc(s.name) : 'بدون ربط (اضغط لاختيار مشترك)'}</b></button>
      <input type="hidden" name="subId" value="${subId || ''}"></div>
    <button class="btn primary block lg" type="submit">حفظ الملاحظة</button>
  </form>`, {
    onMount: (el) => {
      el.querySelector('[data-pick]').onclick = () => pickSubscriber((sub) => {
        el.querySelector('[name=subId]').value = sub.id;
        el.querySelector('#pick-t').textContent = sub.name;
      });
    },
  });
  return w;
}
forms.note = (fd, form) => {
  const text = (fd.get('text') || '').trim();
  if (!text) return toast('اكتب تفاصيل الملاحظة');
  const subId = fd.get('subId') || undefined;
  const connId = !subId && form.dataset.conn ? form.dataset.conn : undefined;
  S.add('notes', { type: 'other', text, subId, connId, done: false });
  S.logAct(`أضاف ملاحظة: ${text.length > 70 ? text.slice(0, 70) + '…' : text}`, subId, 'note');
  closeSheet();
  toast('تمت إضافة الملاحظة');
};

/* ───────── اختيار مشترك / بحث ───────── */
export function pickSubscriber(cb, title = 'اختر المشترك') {
  const draw = (q) => {
    const n = normDigits(q.trim());
    let list = S.allSubs();
    if (q.trim()) list = list.filter((s) => s.name.includes(q.trim()) || (/^\d+$/.test(n) && String(S.pathOf(s).conn?.no) === n));
    list.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    return list.length ? list.slice(0, 40).map((s) => subRow(s, false, true).replace('data-act="open-sub"', `data-pick-id="${s.id}"`)).join('') : empty('search', 'لا نتائج', '');
  };
  const w = openSheet(`<h3 class="sh-title">${esc(title)}</h3>
    <label class="search">${icon('search')}<input id="pq" type="search" placeholder="ابحث بالاسم أو رقم الجوزة" autocomplete="off" autofocus></label>
    <div class="pick-list list" id="pl">${draw('')}</div>`, { tall: true });
  const out = w.querySelector('#pl');
  w.querySelector('#pq').addEventListener('input', (e) => { out.innerHTML = draw(e.target.value); });
  out.addEventListener('click', (e) => {
    const r = e.target.closest('[data-pick-id]'); if (!r) return;
    const sub = S.ix().sub.get(r.dataset.pickId);
    closeSheet();
    cb(sub);
  });
}

/* ───────── الهيكل ───────── */
export function generatorSheet(g) {
  openSheet(`<form data-form="gen" data-id="${g?.id || ''}">
    <h3 class="sh-title">${g ? 'تعديل المولدة' : 'مولدة جديدة'}</h3>
    <label class="field"><span>اسم المولدة</span><input name="name" value="${esc(g?.name || '')}" placeholder="مثال: المولدة الجديدة" autocomplete="off" required autofocus></label>
    <label class="field"><span>سعة المولدة (أمبير)</span><input name="capacity" inputmode="decimal" value="${g?.capacity > 0 ? g.capacity : ''}" placeholder="مثال: 100" autocomplete="off"></label>
    <p class="hint">كل مولدة تحصل تلقائيًا على 3 فيزات، ويمكنك تغيير أسمائها لاحقًا. سعر الأمبير يُحدَّد من شاشة «التسعيرات».</p>
    <button class="btn primary block lg" type="submit">${g ? 'حفظ' : 'إضافة المولدة'}</button></form>`);
}
forms.gen = (fd, form) => {
  const name = (fd.get('name') || '').trim(); if (!name) return toast('اكتب الاسم');
  const capacity = parseNum(fd.get('capacity'));
  if (form.dataset.id) { S.upd('generators', form.dataset.id, { name, capacity: capacity > 0 ? capacity : null }); toast('تم الحفظ'); closeSheet(); }
  else { const g = S.addGenerator({ name }); if (capacity > 0) S.upd('generators', g.id, { capacity }); closeSheet(); toast('تمت إضافة المولدة'); nav.go(`/gen/${g.id}`); }
};
function phasesSheet(genId) {
  const ps = S.phasesOf(genId);
  openSheet(`<form data-form="phases" data-id="${genId}"><h3 class="sh-title">أسماء الفيزات</h3>
    ${ps.map((p) => `<label class="field"><span>${esc(p.name)}</span><input name="p_${p.id}" value="${esc(p.name)}" autocomplete="off"></label>`).join('')}
    <button class="btn primary block lg" type="submit">حفظ</button></form>`);
}
function addPhaseSheet(genId) {
  const n = S.phasesOf(genId).length + 1;
  openSheet(`<form data-form="addphase" data-id="${genId}"><h3 class="sh-title">إضافة فيز</h3>
    <label class="field"><span>اسم الفيز</span><input name="name" value="فيز ${n}" autocomplete="off" required autofocus></label>
    <button class="btn primary block lg" type="submit">${icon('plus')}إضافة</button></form>`);
}
forms.addphase = (fd, form) => {
  const name = (fd.get('name') || '').trim(); if (!name) return toast('اكتب اسم الفيز');
  const p = S.addPhase({ generatorId: form.dataset.id, name }); ui.phase[form.dataset.id] = p.id;
  closeSheet(); toast('تمت إضافة الفيز');
};
forms.phases = (fd, form) => {
  S.phasesOf(form.dataset.id).forEach((p) => { const v = (fd.get('p_' + p.id) || '').trim(); if (v && v !== p.name) S.upd('phases', p.id, { name: v }); });
  closeSheet(); toast('تم الحفظ');
};
export function cabinetSheet({ phaseId, cab }) {
  openSheet(`<form data-form="cab" data-phase="${phaseId || ''}" data-id="${cab?.id || ''}">
    <h3 class="sh-title">${cab ? 'تعديل الكابينة' : 'كابينة جديدة'}</h3>
    <label class="field"><span>اسم الكابينة</span><input name="name" value="${esc(cab?.name || '')}" placeholder="مثال: كابينة الشهاب (1)" autocomplete="off" required autofocus></label>
    <button class="btn primary block lg" type="submit">${cab ? 'حفظ' : 'إضافة الكابينة'}</button></form>`);
}
forms.cab = (fd, form) => {
  const name = (fd.get('name') || '').trim(); if (!name) return toast('اكتب الاسم');
  if (form.dataset.id) S.upd('cabinets', form.dataset.id, { name });
  else { const c = S.addCabinet({ phaseId: form.dataset.phase, name }); closeSheet(); toast('تمت إضافة الكابينة'); return nav.go(`/cab/${c.id}`); }
  closeSheet(); toast('تم الحفظ');
};
function connSheet(id) {
  const c = S.ix().conn.get(id);
  openSheet(`<form data-form="conn" data-id="${id}"><h3 class="sh-title">الجوزة ${c.no}</h3>
    <label class="field"><span>رقم الجوزة</span><input name="no" inputmode="numeric" value="${c.no}" autocomplete="off"></label>
    <div class="field"><span>الحالة الفنية</span><div class="tchips">${Object.entries(CONN_STATES).map(([k, t]) => `<label class="tchip"><input type="radio" name="state" value="${k}" ${(c.state || 'ok') === k ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></div>
    <button class="btn primary block lg" type="submit">حفظ</button>
    <button class="btn danger-ghost block" type="button" data-act="del-conn" data-id="${id}" data-close="1">${icon('trash')}حذف الجوزة ومشتركيها</button></form>`);
}
forms.conn = (fd, form) => {
  const no = parseInt(normDigits(fd.get('no')), 10);
  if (!no) return toast('رقم غير صالح');
  S.upd('connections', form.dataset.id, { no, state: fd.get('state') });
  closeSheet(); toast('تم الحفظ');
};
/* ───────── التسعيرات ───────── */
export function priceSheet(ym) {
  const own = S.priceOwn(ym); const cur = S.priceFor(ym); const prevP = S.priceFor(ymAdd(ym, -1));
  const gens = S.generators(); const per = S.periodOf(ym);
  const w = openSheet(`<form data-form="price" data-ym="${ym}">
    <h3 class="sh-title">تسعيرة ${esc(ymLabel(ym))}</h3>
    <label class="field"><span>سعر الأمبير الواحد (${CUR})</span><input name="price" data-money inputmode="decimal" value="${cur > 0 ? cur : ''}" placeholder="${prevP > 0 ? `الشهر السابق: ${fmtNum(prevP)}` : 'مثال: 9000'}" autocomplete="off" autofocus required></label>
    ${gens.length > 1 ? `<details class="adv"><summary>${icon('gen')}سعر خاص لمولدة معينة (اختياري)</summary>
      ${gens.map((g) => `<label class="field"><span>${esc(g.name)}</span><input name="g_${g.id}" data-money inputmode="decimal" value="${own?.byGen?.[g.id] > 0 ? own.byGen[g.id] : ''}" placeholder="اتركه فارغًا لاستعمال السعر العام" autocomplete="off"></label>`).join('')}</details>` : ''}
    <div class="field"><span>فترة التسعيرة (تُطبع في الوصل)</span><small class="muted sm">من تاريخ</small>${dateSel('f', per.from)}<small class="muted sm">إلى تاريخ</small>${dateSel('t', per.to)}</div>
    <p class="hint">كل شهر يُحدَّد سعره يدويًا ولا يرث من غيره. التسديدات المسجّلة سابقًا لا تتغير.</p>
    <button class="btn primary block lg" type="submit">${icon('check')}حفظ التسعيرة</button>
    ${own ? `<button class="btn danger-ghost block" type="button" data-act="price-clear" data-ym="${ym}" data-close="1">إزالة التحديد (يرجع للموروث)</button>` : ''}
  </form>`);
  return w;
}
forms.price = (fd, form) => {
  const price = parseNum(fd.get('price'));
  if (!(price > 0)) return toast('اكتب سعر الأمبير');
  const byGen = {};
  S.generators().forEach((g) => { const v = parseNum(fd.get('g_' + g.id)); if (v > 0) byGen[g.id] = v; });
  const from = readDate(fd, 'f'); const to = readDate(fd, 't');
  if (to < from) return toast('تاريخ النهاية قبل تاريخ البداية');
  const { y: py, m: pm } = ymParse(form.dataset.ym); const q2 = (n) => String(n).padStart(2, '0');
  const dflt = from === `${py}-${q2(pm)}-01` && to === `${py}-${q2(pm)}-${q2(new Date(py, pm, 0).getDate())}`; // الشهر كاملًا = بلا فترة مخصصة
  S.setPrice(form.dataset.ym, price, byGen, dflt ? '' : from, dflt ? '' : to);
  closeSheet(); toast(`تم حفظ تسعيرة ${ymLabel(form.dataset.ym)}`);
};

// الضغط المطوّل على شهر: تسديد (أو إلغاء إن كان مسددًا)
export function holdInfo(el) {
  const { id, ym, k } = el.dataset;
  if (k === 'before' || k === 'off' || k === 'paused' || k === 'nosub' || k === 'xfer' || !SY.can('pay')) return null;
  const sb = S.ix().sub.get(id);
  if (k !== 'paid' && sb && S.monthDue(sb, ym) <= 0) { toast(noPriceMsg(ym)); return null; } // لا نُسدّد شهرًا بلا تسعيرة
  const { m } = ymParse(ym);
  return { id, ym, m, cancel: k === 'paid' };
}
export function holdDone({ id, ym, cancel }) {
  const s = S.ix().sub.get(id); if (!s) return;
  if (cancel) {
    const prev = S.unpayMonth(id, ym);
    if (prev) toast(`أُلغي تسديد ${ymLabel(ym)}`, { undo: () => S.restoreRecords(prev), quiet: true });
  } else {
    const prev = S.payMonths(id, [ym]);
    if (!prev) return toast(noPriceMsg(ym));
    toast(`تم تسديد ${ymLabel(ym)} — ${s.name}${crNote(prev)}`, { undo: () => S.restoreRecords(prev), quiet: true, extra: printExtra(prev.__receipt, autoWillPrint()) });
    autoPrintReceipt(prev.__receipt); // يُطبع الوصل فورًا إن كانت الطابعة محددة
  }
}

/* ───────── الصلاحيات ───────── */
const permRows = (perms) => PERMS.map((p) => `<label class="permrow"><input type="checkbox" name="p_${p.k}" ${perms[p.k] !== false ? 'checked' : ''}><span class="sw"></span><div class="grow"><b>${esc(p.t)}</b><small>${esc(p.d)}</small></div></label>`).join('');
const readPerms = (fd) => Object.fromEntries(PERMS.map((p) => [p.k, fd.get('p_' + p.k) !== null]));
function permsSheet(x) {
  openSheet(`<form data-form="perms" data-id="${x.id}"><h3 class="sh-title">صلاحيات ${esc(x.display)}</h3>
    <p class="hint">الصلاحية الموقوفة تُخفي الأزرار المقابلة عنده، ويرفض الخادم أي تغيير منها. التسعيرة يراها ولا يغيّرها دائمًا.</p>
    <div class="permlist">${permRows(x.perms || {})}</div>
    <button class="btn primary block lg" type="submit">${icon('check')}حفظ الصلاحيات</button></form>`);
}
forms.perms = async (fd, form) => {
  const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
  try { await SY.updateUser(form.dataset.id, { perms: readPerms(fd) }); closeSheet(); toast('تم حفظ الصلاحيات'); } catch (e) { toast(e.message); btn.disabled = false; }
};

/* ───────── تحديث التطبيق ───────── */
const mb = (n) => `${(n / 1048576).toFixed(1)} م.ب`;
export function updateSheet(u) {
  hideToast();
  const w = openSheet(`<h3 class="sh-title">تحديث جديد متوفر</h3>
    <div class="card" style="box-shadow:none;background:var(--surface2)"><div class="card-hr"><b>الإصدار ${u.build}</b><small>أنت على ${currentBuild() || 'غير معروف'} · ${mb(u.size)}</small></div></div>
    <div id="upd-prog" hidden><div class="bar"><i style="width:0%"></i></div><p class="hint" id="upd-t"></p></div>
    <button class="btn primary block lg" id="upd-go">${icon('download')}تنزيل وتثبيت</button>
    <button class="btn ghost block" id="upd-later">لاحقًا</button>`);
  const go = w.querySelector('#upd-go'); const prog = w.querySelector('#upd-prog'); const txt = w.querySelector('#upd-t');
  w.querySelector('#upd-later').onclick = () => closeSheet();
  const fin = (r) => {
    go.disabled = false;
    if (r === 'permission') { txt.textContent = 'فعّل «السماح بالتثبيت من هذا المصدر» ثم ارجع واضغط تثبيت.'; go.innerHTML = `${icon('check')}تثبيت`; go.onclick = async () => { try { fin(await install()); } catch (e) { toast('تعذّر التثبيت'); } }; }
    else { txt.textContent = r === 'external' ? 'فُتح رابط التنزيل في المتصفح.' : 'اضغط «تثبيت» في نافذة أندرويد لإكمال التحديث.'; go.innerHTML = `${icon('check')}تم`; go.onclick = () => closeSheet(); }
  };
  go.onclick = async () => {
    go.disabled = true; prog.hidden = false; txt.textContent = 'جارٍ التنزيل…';
    try {
      const r = await downloadAndInstall(u.url, (pct) => { prog.querySelector('i').style.width = pct + '%'; txt.textContent = `جارٍ التنزيل… ${pct}%`; });
      prog.querySelector('i').style.width = '100%';
      fin(r);
    } catch (e) { go.disabled = false; txt.textContent = 'تعذّر التنزيل. تحقق من الاتصال وأعد المحاولة.'; }
  };
}

/* ───────── ملاحظة خاصة (تعلية / توطية) ───────── */
export function specialSheet() {
  const w = openSheet(`<form data-form="special">
    <h3 class="sh-title">ملاحظة خاصة: تعلية أو توطية</h3>
    <div class="field"><span>المشترك</span><button type="button" class="pick" data-pick>${icon('link')}<b id="sp-t">اضغط لاختيار المشترك</b></button><input type="hidden" name="subId"></div>
    <div class="field"><span>الأمبيرات المطلوبة (الحالية <b id="sp-cur">—</b>)</span><div class="stepper"><button type="button" data-step="-1" aria-label="أنقص">−</button><input name="amps" inputmode="decimal" value="" placeholder="0"><button type="button" data-step="1" aria-label="زِد">+</button></div></div>
    <p class="hint" id="sp-d" hidden></p>
    <label class="field"><span>سبب التعلية / التوطية (اختياري)</span><textarea name="text" rows="2" placeholder="اكتب السبب بنفسك، مثال: طلب التقليل لأنه سافر"></textarea></label>
    <label class="permrow" style="border-top:0"><input type="checkbox" name="apply"><span class="sw"></span><div class="grow"><b>تطبيق الأمبيرات الجديدة على المشترك الآن</b><small>اتركه موقوفًا إن كان الطلب لم يُنفَّذ بعد</small></div></label>
    <button class="btn primary block lg" type="submit">حفظ الملاحظة</button></form>`, {
    onMount: (el) => {
      const form = el.querySelector('form'); const amp = form.elements.amps; const d = el.querySelector('#sp-d');
      const show = () => {
        const s = S.ix().sub.get(form.elements.subId.value); const to = parseNum(amp.value);
        if (!s || !(to > 0) || to === s.amps) { d.hidden = true; return; }
        d.hidden = false; d.textContent = `${to > s.amps ? 'تعلية' : 'توطية'}: من ${fmtNum(s.amps)} إلى ${fmtNum(to)} (${to > s.amps ? '+' : '−'}${fmtNum(Math.abs(to - s.amps))} أمبير)`;
      };
      el.querySelector('[data-pick]').onclick = () => pickSubscriber((sub) => {
        form.elements.subId.value = sub.id; el.querySelector('#sp-t').textContent = sub.name; el.querySelector('#sp-cur').textContent = fmtNum(sub.amps);
        amp.value = sub.amps; show();
      });
      form.addEventListener('click', (e) => { if (e.target.closest('[data-step]')) setTimeout(show, 0); });
      amp.addEventListener('input', show);
    },
  });
  return w;
}
forms.special = (fd) => {
  const subId = fd.get('subId'); const s = S.ix().sub.get(subId);
  if (!s) return toast('اختر المشترك');
  const to = parseNum(fd.get('amps')); const text = (fd.get('text') || '').trim();
  if (!(to > 0)) return toast('اكتب الأمبيرات المطلوبة');
  if (to === s.amps) return toast('الأمبيرات مساوية للحالية');
  if (fd.get('apply') !== null) S.setAmps(subId, to, text); else S.addAmpsNote({ subId, from: s.amps, to, text, auto: false });
  closeSheet(); toast('تم الحفظ في الملاحظات الخاصة');
};


/* ───────── إيقاف المشترك مؤقتًا / استئنافه ───────── */
function pauseSheet(subId, ym0) {
  const s0 = S.ix().sub.get(subId); if (!s0) return;
  const st = { year: ym0 ? ymParse(ym0).y : ui.year, sel: ym0 || (ymParse(ymNow()).y === ui.year ? ymNow() : `${ui.year}-01`), edit: '', type: 'open' };
  const fmt = (iso) => iso.replace(/-/g, '/');
  const wrap = openSheet('<div class="pz"></div>', { tall: true });
  const root = wrap.querySelector('.pz');
  const render = () => {
    const s = S.ix().sub.get(subId); if (!s) return;
    const ym = st.sel; const { y, m } = ymParse(ym); const n = S.daysIn(ym);
    const startISO = S.isoOf(y, m, 1); const endISO = S.isoOf(y, m, n);
    const hits = S.pausesOf(s).filter((p) => p.from <= endISO && (!p.to || p.to > startISO));
    const dsel = (pre, iso) => dateSel(pre, iso);
    const defDay = ym === ymNow() ? S.todayISO() : startISO;
    const act = S.activeDays(s, ym);
    const sum = `<div class="kv"><span>الأيام الفعالة</span><b>${fmtNum(act)} من ${fmtNum(n)}</b></div>
      <div class="kv"><span>اشتراك ${esc(ymLabel(ym))}</span><b>${money(S.monthDue(s, ym))}</b></div>`;
    const card = (p) => {
      const open = !p.to;
      const head = `<div class="pz-h"><span class="chip ${open ? 'warn' : 'off'} sm">${open ? 'إيقاف مؤقت (مفتوح)' : 'إيقاف لفترة محددة'}</span></div>
        <div class="kv"><span>تاريخ الإيقاف</span><b>${fmt(p.from)}</b></div>
        <div class="kv"><span>تاريخ الاستئناف</span><b>${p.to ? fmt(p.to) : 'لم يُحدد بعد'}</b></div>${p.reason ? `<div class="kv"><span>السبب</span><b>${esc(p.reason)}</b></div>` : ''}`;
      if (st.edit === 'r:' + p.id) return `<div class="card pz-card"><form data-pz-form="resume" data-pid="${p.id}">${head}
        <div class="field"><span>تاريخ الاستئناف (يعمل الاشتراك من هذا اليوم)</span>${dsel('r', defDay > p.from ? defDay : p.from)}</div>
        <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}تأكيد الاستئناف</button><button class="btn soft" type="button" data-pz="cancel">إلغاء</button></div></form></div>`;
      if (st.edit === 'e:' + p.id) return `<div class="card pz-card"><form data-pz-form="edit" data-pid="${p.id}"><div class="pz-h"><b>تعديل الإيقاف</b></div>
        <div class="field"><span>تاريخ الإيقاف</span>${dsel('f', p.from)}</div>
        <label class="field"><span>سبب الإيقاف (اختياري)</span><input name="reason" value="${esc(p.reason || '')}" autocomplete="off"></label>
        <label class="permrow" style="border-top:0"><input type="checkbox" name="open" ${open ? 'checked' : ''}><span class="sw"></span><div class="grow"><b>مفتوح (بلا تاريخ استئناف)</b><small>يستمر حتى تستأنفه لاحقًا</small></div></label>
        <div class="field" data-pz-to ${open ? 'hidden' : ''}><span>تاريخ الاستئناف</span>${dsel('t', p.to || S.isoOf(y, m, n))}</div>
        <div class="btn-row"><button class="btn primary grow" type="submit">${icon('check')}حفظ</button><button class="btn soft" type="button" data-pz="cancel">إلغاء</button></div></form></div>`;
      return `<div class="card pz-card">${head}${sum}
        <div class="btn-row">${open ? `<button class="btn primary grow" type="button" data-pz="resume" data-pid="${p.id}">${icon('play')}استئناف</button>` : ''}<button class="btn soft grow" type="button" data-pz="edit" data-pid="${p.id}">${icon('edit')}تعديل</button><button class="btn danger-ghost" style="margin:0" type="button" data-pz="del" data-pid="${p.id}" aria-label="حذف الإيقاف">${icon('trash')}</button></div></div>`;
    };
    const fresh = `<div class="card pz-card"><form data-pz-form="new"><div class="pz-h"><b>إيقاف جديد من ${esc(ymLabel(ym))}</b></div>
        <div class="field"><span>تاريخ الإيقاف (يوم الإيقاف نفسه مطفأ)</span>${dsel('f', defDay)}</div>
        <label class="field"><span>سبب الإيقاف (اختياري)</span><input name="reason" placeholder="اكتب السبب بنفسك" autocomplete="off"></label>
        <input type="hidden" name="type" value="${st.type}">
        <div class="seg" role="tablist"><button type="button" class="${st.type === 'open' ? 'on' : ''}" data-pz="type" data-t="open">مؤقت (مفتوح)</button><button type="button" class="${st.type === 'fixed' ? 'on' : ''}" data-pz="type" data-t="fixed">لفترة محددة</button></div>
        <div class="field" data-pz-to ${st.type === 'open' ? 'hidden' : ''}><span>تاريخ الاستئناف (يبدأ الاشتراك من هذا اليوم)</span>${dsel('t', S.isoOf(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1))}</div>
        <p class="hint" id="pz-prev"></p>
        <button class="btn primary block lg" type="submit">${icon('pause')}تثبيت الإيقاف</button></form></div>`;
    const legacy = s.active === false ? `<div class="banner info">${icon('info')}<span>هذا المشترك موقوف إيقافًا كاملًا (قديم).</span><button class="btn soft sm" type="button" data-pz="reactivate">إعادة تفعيل</button></div>` : '';
    root.innerHTML = `<h3 class="sh-title">إيقاف المشترك</h3>
      <p class="muted pad-b">${esc(s.name)} · بياناته وأمبيراته تبقى كما هي ويتوقف الاحتساب فقط. اختر الشهر ثم حدد اليوم.</p>${legacy}
      <div class="yr"><button type="button" data-pz="year" data-d="-1" aria-label="السنة السابقة">${icon('back')}</button><b>${st.year}</b><button type="button" data-pz="year" data-d="1" aria-label="السنة التالية">${icon('next')}</button></div>
      <div class="mgrid">${monthTiles(s, st.year, (mm, k) => `data-pz="m" data-ym="${mm}" data-k="${k}"`, st.sel)}</div>
      <div class="legend"><span><i class="lg c-green"></i>مسدد</span><span><i class="lg c-red"></i>مستحق شهر</span><span><i class="lg c-yellow"></i>أكثر من شهر</span><span><i class="lg half-g"></i>ناقص</span><span><i class="lg c-blue"></i>محوّل</span><span><i class="lg future"></i>قادم</span><span><i class="lg half-b"></i>إيقاف</span><span><i class="lg full-b"></i>غير مشترك</span></div>
      <h4 class="pz-t">${esc(ymLabel(ym))}</h4>
      ${hits.length ? hits.map(card).join('') : ''}
      ${hits.some((p) => !p.to) ? '' : fresh}`;
    applyDigits(root);
    preview();
  };
  // معاينة المبلغ قبل التثبيت
  const preview = () => {
    const f = root.querySelector('[data-pz-form="new"]'); const el = root.querySelector('#pz-prev'); if (!f || !el) return;
    const s = S.ix().sub.get(subId); const fd = new FormData(f);
    const from = readDate(fd, 'f'); const to = fd.get('type') === 'fixed' ? readDate(fd, 't') : '';
    const err = S.pauseError(s, from, to);
    if (err) { el.textContent = err; el.classList.add('bad'); return; }
    el.classList.remove('bad');
    const ps = [...(s.pauses || []), { id: 'x', from, to }];
    const ym = st.sel; const n = S.daysIn(ym);
    const off = S.offDaysWith(ps, ym);
    el.textContent = `${ymLabel(ym)}: ${fmtNum(n - off)} من ${fmtNum(n)} يومًا فعّالًا ← الاشتراك ${money(S.dueWith(s, ym, ps))}`;
  };
  const done = (err, ok) => { if (err) { toast(err); return false; } toast(ok); render(); return true; };
  wrap.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pz]'); if (!b || !root.contains(b)) return;
    const a = b.dataset.pz; const s = S.ix().sub.get(subId);
    if (a === 'year') { st.year += +b.dataset.d; render(); }
    else if (a === 'm') { st.sel = b.dataset.ym; st.edit = ''; render(); }
    else if (a === 'type') { st.type = b.dataset.t; const f = root.querySelector('[data-pz-form="new"]'); f.elements.type.value = st.type; f.querySelectorAll('[data-pz="type"]').forEach((x) => x.classList.toggle('on', x === b)); f.querySelector('[data-pz-to]').hidden = st.type === 'open'; preview(); }
    else if (a === 'resume') { st.edit = 'r:' + b.dataset.pid; render(); }
    else if (a === 'edit') { st.edit = 'e:' + b.dataset.pid; render(); }
    else if (a === 'cancel') { st.edit = ''; render(); }
    else if (a === 'del') { if (await confirmBox({ title: 'حذف الإيقاف؟', text: 'تعود الأشهر إلى حسابها العادي.', ok: 'حذف', danger: true })) { const prev = S.removePause(subId, b.dataset.pid); toast('حُذف الإيقاف', { undo: () => S.restorePauses(subId, prev), quiet: true }); render(); } }
    else if (a === 'reactivate') { S.upd('subscribers', s.id, { active: true }); S.logAct(`تفعيل مشترك: ${s.name}`, s.id, 'sub'); render(); }
  });
  wrap.addEventListener('change', (e) => {
    const f = e.target.closest('[data-pz-form]'); if (!f) return;
    if (e.target.name === 'open') f.querySelector('[data-pz-to]').hidden = e.target.checked;
    if (f.dataset.pzForm === 'new') preview();
  });
  wrap.addEventListener('submit', (e) => {
    const f = e.target.closest('[data-pz-form]'); if (!f) return;
    e.preventDefault(); const fd = new FormData(f); const k = f.dataset.pzForm;
    if (k === 'new') { const from = readDate(fd, 'f'); const to = fd.get('type') === 'fixed' ? readDate(fd, 't') : ''; if (done(S.addPause(subId, from, to, (fd.get('reason') || '').trim()), to ? 'تم تثبيت الإيقاف المحدد' : 'تم الإيقاف المؤقت')) { sfx.tap && sfx.tap(); st.sel = from.slice(0, 7); st.year = +from.slice(0, 4); render(); } }
    else if (k === 'resume') done(S.resumePause(subId, f.dataset.pid, readDate(fd, 'r')), 'تم استئناف الاشتراك') && (st.edit = '', render());
    else if (k === 'edit') done(S.editPause(subId, f.dataset.pid, readDate(fd, 'f'), fd.get('open') !== null ? '' : readDate(fd, 't'), (fd.get('reason') || '').trim()), 'تم حفظ التعديل') && (st.edit = '', render());
  });
  render();
}

/* ───────── تفاصيل الخصومات ───────── */
function discSheet() {
  const ym = ui.ym; const rep = S.discountReport(ym);
  const list = S.live('receipts').filter((r) => r.disc && !r.voided).sort((a, b) => b.at - a.at);
  const rows = list.map((r) => {
    const sub = S.ix().sub.get(r.subId); const cancel = r.kind === 'cancel';
    const months = (r.items || []).map((i) => ymLabel(i.ym)).join('، ');
    return `<div class="li"><span class="dot ${cancel ? 'bad' : 'warn'}"></span><div class="grow"><b>${esc(sub ? sub.name : 'مشترك محذوف')}</b><small>${esc(months)} · ${esc(S.byName(r) || 'غير معروف')} · ${esc(dt(r.at))}</small></div><b class="${cancel ? 'bad' : ''}">${cancel ? '−' : ''}${money(r.disc)}</b></div>`;
  }).join('');
  openSheet(`<h3 class="sh-title">الخصومات</h3>
    <div class="kv"><span>الإجمالي</span><b>${money(rep.total)}</b></div>
    <div class="kv"><span>${esc(ymLabel(ym))}</span><b>${money(rep.month)}</b></div>
    ${rows ? `<div class="list" style="margin-top:8px;max-height:46vh;overflow:auto">${rows}</div>` : '<p class="muted sm">لا توجد خصومات مسجّلة.</p>'}`);
}

/* ───────── تفاصيل نشاط (من سجل النشاط) ───────── */
function logSheet(id) {
  const l = S.raw().log.find((x) => x.id === id); if (!l) return;
  const sub = l.subId ? S.ix().sub.get(l.subId) : null;
  const near = (arr) => arr.find((x) => x.subId === l.subId && Math.abs((x.at || 0) - l.at) < 4000);
  const rc = (l.k === 'pay' || l.k === 'cancel') ? (S.live('receipts').find((r) => r.id === l.ref) || near(S.live('receipts'))) : null;
  const debt = l.k === 'debt' ? (S.live('debts').find((x) => x.id === l.ref) || near(S.live('debts'))) : null;
  const when = new Date(l.at); const p = (n) => String(n).padStart(2, '0');
  const kv = (k, v) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`;
  const rows = [kv('التاريخ', `${when.getFullYear()}/${p(when.getMonth() + 1)}/${p(when.getDate())} ${p(when.getHours())}:${p(when.getMinutes())}:${p(when.getSeconds())}`), kv('المنفّذ', esc(S.byName(l) || '—'))];
  if (sub) rows.push(kv('المشترك', esc(sub.name)));
  if (rc) {
    (rc.items || []).forEach((it) => rows.push(kv(esc(ymLabel(it.ym)), money(Math.abs(it.amount)))));
    rows.push(kv(rc.kind === 'cancel' ? 'المبلغ الملغى' : 'المبلغ المستلم', money(Math.abs(rc.amount))));
    if (rc.credit) rows.push(kv(rc.kind === 'cancel' ? 'أُعيد إلى «له علينا»' : 'خُصم من «له علينا»', money(rc.credit)));
    if (rc.voided) rows.push(kv('الحالة', 'وصل ملغى'));
  }
  if (debt) { rows.push(kv('النوع', { debt: 'دين', payment: 'تسديد دين', credit: 'طلب المشترك (له علينا)', refund: 'سدّدنا للمشترك' }[debt.kind] || 'قيد')); rows.push(kv('المبلغ', money(debt.amount))); if (debt.note) rows.push(kv('السبب', esc(debt.note))); }
  const btn = (ic, t, act, id2, cls = 'soft') => `<button class="btn ${cls} grow" data-act="${act}" data-id="${id2}" data-close="1">${icon(ic)}${t}</button>`;
  const acts = [];
  if (rc) acts.push(`<div class="btn-row">${btn('printer', 'طباعة الوصل', 'print-receipt', rc.id, 'primary')}${btn('upload', 'مشاركة الوصل', 'share-receipt', rc.id)}</div>`);
  if (debt) acts.push(`<div class="btn-row">${btn('printer', 'طباعة الوصل', 'print-debt', debt.id, 'primary')}${btn('upload', 'مشاركة الوصل', 'share-debt', debt.id)}</div>`);
  if (sub) acts.push(`<div class="btn-row">${btn('user', 'فتح حساب المشترك', 'open-sub', sub.id)}</div>`);
  if (l.k === 'note') acts.push(`<div class="btn-row"><button class="btn soft grow" data-act="go" data-to="/notes" data-close="1">${icon('note')}فتح الملاحظات</button></div>`);
  openSheet(`<h3 class="sh-title">تفاصيل النشاط</h3><p class="muted pad-b" style="font-weight:700;color:var(--ink)">${esc(l.text)}</p><div>${rows.join('')}</div>${acts.join('')}`);
}

/* ───────── تعيين سعر لعدة أشهر ───────── */
function bulkPriceSheet() {
  const cy = new Date().getFullYear(); const years = []; for (let y = cy - 3; y <= cy + 1; y++) years.push(y);
  const starts = S.allSubs().map((x) => x.startYM).filter(Boolean).sort();
  const f = starts[0] || `${cy}-01`; const fp = ymParse(f); const tp = ymParse(ymNow());
  const sel = (nm, m, y) => `<div class="two"><select name="${nm}m">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${i + 1 === m ? 'selected' : ''}>شهر ${i + 1}</option>`).join('')}</select><select name="${nm}y">${years.map((yy) => `<option ${yy === y ? 'selected' : ''}>${yy}</option>`).join('')}</select></div>`;
  openSheet(`<form data-form="price-bulk"><h3 class="sh-title">تعيين سعر لعدة أشهر</h3>
    <div class="field"><span>من</span>${sel('f', fp.m, fp.y)}</div>
    <div class="field"><span>إلى</span>${sel('t', tp.m, tp.y)}</div>
    <label class="field"><span>سعر الأمبير الواحد (${CUR})</span><input name="price" data-money inputmode="decimal" placeholder="مثال: 9000" autocomplete="off" required autofocus></label>
    <label class="permrow" style="border-top:0"><input type="checkbox" name="replace"><span class="sw"></span><div class="grow"><b>استبدال الأسعار المحددة سابقًا</b><small>موقوف: تُحدَّد الأشهر بلا تسعيرة فقط</small></div></label>
    <button class="btn primary block lg" type="submit">${icon('check')}تعيين السعر</button></form>`);
}
forms['price-bulk'] = (fd) => {
  if (!SY.isManager()) return;
  const price = parseNum(fd.get('price')); if (!(price > 0)) return toast('اكتب سعر الأمبير');
  const a = ymOf(fd.get('fy'), fd.get('fm')); const b = ymOf(fd.get('ty'), fd.get('tm'));
  if (a > b) return toast('الشهر الأول بعد الأخير');
  const list = ymRange(a, b); if (list.length > 60) return toast('المدى طويل جدًا (60 شهرًا كحد أقصى)');
  const replace = fd.get('replace') !== null; let n = 0;
  for (const ym of list) { if (!replace && S.priceOwn(ym)) continue; S.setPrice(ym, price); n++; }
  closeSheet(); toast(n ? `تم تحديد سعر ${fmtNum(price)} لـ ${n} ${n > 2 ? 'أشهر' : 'شهر'}` : 'كل الأشهر المحددة لها تسعيرة أصلًا');
};

/* ───────── جدول المشتركين: تعديل ───────── */
function monthSheet(sub, ym) {
  const k = S.monthState(sub, ym); const { y, m } = ymParse(ym);
  if (k === 'before') return toast('هذا الشهر قبل بداية حساب المشترك');
  if (k === 'off') return toast('هذا الحساب بلا أمبيرية محتسبة فلا يُحاسَب.');
  if (k === 'nosub') return toast(`غير مشترك في هذا الشهر${sub.nonsub[ym] ? ': ' + sub.nonsub[ym] : ''}`);
  if (k === 'xfer') return xferCancelAsk(sub, ym);
  if (k !== 'paid' && S.monthDue(sub, ym) <= 0) return toast(noPriceMsg(ym));
  const d = `data-id="${sub.id}" data-ym="${ym}"`; const items = [];
  if (k !== 'paid') items.push(menuItem('check', k === 'partial' ? `إكمال التسديد (متبقي ${fmtNum(S.remainOf(sub, ym))})` : 'تسديد كامل', 'tbl-pay', d));
  items.push(menuItem('wallet', 'تسديد مبلغ جزئي أو مختلف', 'tbl-partial', d));
  if (k === 'paid' || k === 'partial') items.push(menuItem('undo', 'إلغاء التسديد', 'tbl-cancel', d, true));
  menuSheet(`${sub.name} — ${y} / شهر ${m}`, items);
}
// ضغطة مطولة على اسم المشترك في وضع التعديل: تغيير موقعه
export function tableHold({ sub, col }) {
  if (col !== 'name' || !ui.tblEdit) return false;
  haptic('light'); moveSheet(sub.id); return true;
}
export function tableTap({ sub, col, m }) {
  const edit = ui.tblEdit;
  if (col === 'no' || (col === 'name' && !edit)) return nav.go(`/sub/${sub.id}`);
  if (!edit) return;
  if (col === 'name') { if (SY.can('subs')) subSheet({ subId: sub.id }); else toast('ليست لديك صلاحية التعديل'); return; }
  if (col === 'amps') {
    if (!SY.can('subs')) return toast('ليست لديك صلاحية التعديل');
    return promptSheet({ title: `أمبيرات ${sub.name}`, label: 'عدد الأمبيرات', mode: 'decimal', value: sub.amps, hint: 'أي تغيير يُحفظ تلقائيًا في «الملاحظات الخاصة» كتعلية أو توطية.', extra: 'سبب التعلية / التوطية (اختياري)', onSave: (v, why) => { const n = parseNum(v); if (!(n > 0)) { toast('اكتب رقمًا صحيحًا'); return false; } if (S.setAmps(sub.id, n, why)) toast('تم تغيير الأمبيرات'); } });
  }
  if (col === 'month') { if (!SY.can('pay')) return toast('ليست لديك صلاحية التسديد'); monthSheet(sub, ymOf(ui.tyear, m)); }
}

forms.prompt = (fd, form) => { const ok = form._save(fd.get('v'), (fd.get('x') || '').trim()); if (ok !== false) closeSheet(); };

/* ───────── الإعدادات والبيانات ───────── */
forms.onboard = (fd) => {
  const pr = parseNum(fd.get('price'));
  if (pr > 0) S.setPrice(ymNow(), pr);
  { const nm = (fd.get('user') || '').trim(); if (nm && !S.actor()) S.setSetting('user', nm); } // لا نمسح اسم الحساب
  S.setSetting('onboarded', true);
  const g = S.addGenerator({ name: (fd.get('name') || 'المولدة 1').trim(), price: 0 });
  toast('جاهز! أضف الآن أول كابينة');
  nav.go(`/gen/${g.id}`);
};
forms.import = (fd) => {
  const { rows } = S.parseQuick(fd.get('text'));
  if (!rows.length) return toast('لا توجد أسطر صالحة');
  const n = S.importRows(fd.get('cab'), rows, ymNow());
  toast(`تم استيراد ${n} مشترك`, { snd: 'added' });
  nav.go(`/cab/${fd.get('cab')}`);
};

/* ───────── الإجراءات ───────── */
function ledgerSheet({ kind, partyId }) {
  const party = partyId ? S.live('parties').find((p) => p.id === partyId) : null;
  const simple = !party && (kind === 'in' || kind === 'out' || kind === 'term'); // وارد خارجي / مصروف نقدي / مصروف دَين بمدة: الاسم والمبلغ (والتاريخ) فقط
  const title = { in: 'وارد خارجي', out: party ? `تسديد إلى ${party.name}` : 'مصروف نقدي', owe: `مطلوب لـ ${party?.name || ''}`, term: 'مصروف دَينًا بتحديد مدة' }[kind];
  const today = new Date().toISOString().slice(0, 10);
  const nameLab = kind === 'in' ? 'اسم الوارد' : 'اسم المصروف';
  const ph = kind === 'in' ? 'مثال: إيجار محل، بيع أسلاك' : 'مثال: دهن، أجور عمال';
  openSheet(simple ? `<form data-form="ledger" data-kind="${kind}" data-party="">
    <h3 class="sh-title">${esc(title)}</h3>
    <label class="field"><span>${nameLab}</span><input name="cat" placeholder="${ph}" autocomplete="off" required autofocus></label>
    <label class="field"><span>المبلغ (${CUR})</span><input name="amount" data-money inputmode="decimal" autocomplete="off" required></label>
    ${kind === 'term' ? `<label class="field"><span>${icon('calendar')} تاريخ الاستحقاق (من التقويم)</span><input type="date" name="due" value="${today}" required></label>` : ''}
    <button class="btn primary block lg" type="submit">${icon('check')}حفظ</button></form>` : `<form data-form="ledger" data-kind="${kind}" data-party="${partyId || ''}">
    <h3 class="sh-title">${esc(title)}</h3>
    <label class="field"><span>المبلغ (${CUR})</span><input name="amount" data-money inputmode="decimal" autocomplete="off" required autofocus></label>
    <label class="field"><span>ملاحظة (مثال: برميل، طلب فلوس…)</span><input name="note" autocomplete="off"></label>
    <label class="field"><span>التاريخ</span><input type="date" name="date" value="${today}"></label>
    <button class="btn primary block lg" type="submit">${icon('check')}حفظ</button></form>`);
}
forms.ledger = (fd, form) => {
  const amount = parseNum(fd.get('amount'));
  const kind = form.dataset.kind; const cat = (fd.get('cat') || '').trim();
  if (form.dataset.party === '' && !cat) return toast(kind === 'in' ? 'اكتب اسم الوارد' : 'اكتب اسم المصروف');
  if (!(amount > 0)) return toast('اكتب المبلغ');
  const due = fd.get('due');
  if (kind === 'term' && !due) return toast('اختر تاريخ الاستحقاق');
  const ds = fd.get('date'); const d = ds && ds !== new Date().toISOString().slice(0, 10) ? new Date(`${ds}T12:00:00`).getTime() : Date.now();
  S.addLedger({ kind, amount, cat, partyId: form.dataset.party || null, note: (fd.get('note') || '').trim(), at: Number.isFinite(d) ? d : Date.now(), due: due || '' });
  closeSheet(); toast('تم الحفظ');
};
// تفاصيل واردات مشرف (إيصالات الشهر المحدد)
function staffSheet(name) {
  const ym = ui.ym; const list = S.receiptsOfName(name, ym); const tot = list.reduce((t, r) => t + r.amount, 0);
  openSheet(`<h3 class="sh-title">${esc(name)}</h3>
    <div class="kv"><span>واردات ${esc(ymLabel(ym))}</span><b>${money(tot)}</b></div>
    ${list.length ? `<div class="list" style="margin-top:8px;max-height:52vh;overflow:auto">${list.map((r) => { const sb = S.ix().sub.get(r.subId); const cancel = r.kind === 'cancel'; return `<div class="li"><span class="dot ${cancel ? 'bad' : 'ok'}"></span><div class="grow"><b>${esc(sb ? sb.name : 'مشترك محذوف')}</b><small>${cancel ? 'إلغاء · ' : ''}${esc((r.items || []).map((i) => ymLabel(i.ym)).join('، '))} · ${esc(dt(r.at))}</small></div><b class="${cancel ? 'bad' : 'ok'}">${money(r.amount)}</b></div>`; }).join('')}</div>` : '<p class="muted sm">لا توجد إيصالات في هذا الشهر.</p>'}`);
}
forms.login = async (fd, form) => {
  const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
  try { await SY.login(String(fd.get('username')).trim(), String(fd.get('password'))); toast('أهلًا ' + (SY.user()?.display || '')); nav.go('/home'); startWatch({ ask: true }).then(() => setTimeout(askPowerOnce, 1500)); } catch (e) { toast(e.message); } finally { btn.disabled = false; }
};
forms.setup = async (fd, form) => {
  const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
  try { await SY.setup({ name: String(fd.get('name')).trim(), display: String(fd.get('display')).trim(), username: String(fd.get('username')).trim(), password: String(fd.get('password')) }); closeSheet(); toast('تم إنشاء المساحة'); nav.go('/home'); } catch (e) { toast(e.message); btn.disabled = false; }
};
forms['user-new'] = async (fd, form) => {
  const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
  try { await SY.createSupervisor({ username: String(fd.get('username')).trim(), password: String(fd.get('password')), display: String(fd.get('display')).trim(), perms: readPerms(fd) }); closeSheet(); toast('تم إنشاء الحساب'); } catch (e) { toast(e.message); btn.disabled = false; }
};
forms.party = (fd) => {
  const name = (fd.get('name') || '').trim(); if (!name) return toast('اكتب اسم القائمة');
  const p = S.addParty(name); closeSheet(); nav.go(`/party/${p.id}`);
};

let pendingBackup = null;
function backupSheet(obj, r, fname) {
  pendingBackup = obj; const m = r.meta; const c = r.cur;
  const dtx = (ts) => { if (!ts) return '—'; const d = new Date(ts); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  const rows = [['تاريخ التصدير', 'الآن', dtx(Date.parse(m.exportedAt))], ['آخر تعديل في البيانات', dtx(c.last), dtx(m.last)], ['صدّرها', S.actor() || '—', m.by || '—']];
  const cnt = Object.keys(S.BACKUP_LABELS).map((k) => [S.BACKUP_LABELS[k], fmtNum(c.counts[k]), fmtNum(m.counts[k]), c.counts[k] !== m.counts[k]]);
  cnt.push(['أشهر مسجّلة (مسددة)', fmtNum(c.months), fmtNum(m.months), c.months !== m.months]);
  const tr = (a, b, x, diff) => `<div class="bk-r ${diff ? 'df' : ''}"><span>${esc(a)}</span><b dir="auto">${esc(String(b))}</b><b dir="auto">${esc(String(x))}</b></div>`;
  openSheet(`<h3 class="sh-title">استيراد نسخة احتياطية</h3>
    <p class="hint" dir="auto">الملف: <b>${esc(fname || '')}</b></p>
    <div class="bk-t"><div class="bk-r bk-h"><span></span><b>الحالية</b><b>المختارة</b></div>
      ${rows.map(([a, b, x]) => tr(a, b, x, false)).join('')}${cnt.map(([a, b, x, d]) => tr(a, b, x, d)).join('')}</div>
    <div class="bk-warn">${icon('alert')}<div><b>تنبيه: عملية خطرة</b><br>الاستيراد يستبدل بيانات الحساب كلها بما في الملف، وينتقل هذا التغيير إلى كل الأجهزة بعد المزامنة. ما أُضيف بعد تاريخ النسخة يُحذف.</div></div>
    <label class="bk-keep"><input type="checkbox" id="bk-keep" checked> احفظ نسخة من البيانات الحالية قبل الاستبدال</label>
    <button class="btn danger block lg" data-act="import-backup-go" type="button">متابعة الاستيراد</button>`);
}

export const actions = {
  'ledger-add': (el) => ledgerSheet({ kind: el.dataset.kind, partyId: el.dataset.party }),
  'staff-open': (el) => staffSheet(el.dataset.name),
  'term-pay': async (el) => { if (await confirmBox({ title: 'تسديد هذا المصروف؟', text: 'يُسجَّل في مصروفات هذا الشهر.', ok: 'تسديد' })) toast(S.payTerm(el.dataset.id) ? 'تم التسديد' : 'تعذّر التسديد'); },
  'term-unpay': async (el) => { if (await confirmBox({ title: 'إلغاء التسديد؟', text: 'يُحذف من مصروفات الشهر ويعود مستحقًا.', ok: 'إلغاء التسديد', danger: true })) S.unpayTerm(el.dataset.id); },
  'term-del': async (el) => { if (await confirmBox({ title: 'حذف هذا المصروف؟', ok: 'حذف', danger: true })) S.delTerm(el.dataset.id); },
  'ledger-del': async (el) => { if (await confirmBox({ title: 'حذف هذه الحركة؟', ok: 'حذف', danger: true })) S.upd('ledger', el.dataset.id, { deleted: true }); },
  'party-add': () => openSheet(`<form data-form="party"><h3 class="sh-title">قائمة جديدة</h3><label class="field"><span>اسم الجهة</span><input name="name" placeholder="مثال: أبو الغاز، الصناعة، محلات محمود" autocomplete="off" required autofocus></label><button class="btn primary block lg" type="submit">إنشاء</button></form>`),
  'party-del': async (el) => { if (await confirmBox({ title: 'حذف القائمة؟', text: 'تُحذف حركاتها أيضًا.', ok: 'حذف', danger: true })) { const id = el.dataset.id; S.live('ledger').filter((e) => e.partyId === id).forEach((e) => S.upd('ledger', e.id, { deleted: true })); S.upd('parties', id, { deleted: true }); nav.back(); } },
  // نسخة للطوارئ: على أندرويد تظهر نافذة «حفظ باسم» ليختار المستخدم المكان، وفي المتصفح تُنزَّل كملف
  'export-backup': async () => {
    const d = new Date(); const p2 = (n) => String(n).padStart(2, '0');
    const name = `hesabat-almolada-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}.json`;
    const json = JSON.stringify(S.backupData());
    const C = window.Capacitor; const W = C && C.Plugins && C.Plugins.GLPower;
    if (C && C.isNativePlatform && C.isNativePlatform() && W && W.saveFile) {
      try { const r = await W.saveFile({ name, mime: 'application/json', data: json }); toast(r && r.saved ? 'تم حفظ النسخة في المكان الذي اخترته' : 'لم يتم الحفظ'); } catch (e) { toast('تعذّر حفظ النسخة'); }
      return;
    }
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000); toast('تم تنزيل النسخة');
  },
  // استيراد نسخة احتياطية: اختيار الملف ← مقارنة الحالي بالمختار ← تحذير ← معادلة ← استبدال
  'import-backup': () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json,text/plain'; inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', async () => {
      const f = inp.files && inp.files[0]; inp.remove(); if (!f) return;
      let obj = null;
      try { obj = JSON.parse(await f.text()); } catch (e) { toast('الملف غير صالح (ليس JSON)'); return; }
      const r = S.inspectBackup(obj);
      if (!r.ok) { toast(r.err); return; }
      backupSheet(obj, r, f.name);
    });
    inp.click();
  },
  'import-backup-go': async (el) => {
    const obj = pendingBackup; if (!obj) return;
    const keep = document.getElementById('bk-keep');
    if (!await mathBox({ title: 'استبدال كل البيانات؟', text: 'ستُستبدل بيانات الحساب كلها (على كل الأجهزة) بما في هذا الملف. هذه العملية لا يمكن التراجع عنها.', ok: 'استبدال البيانات' })) return;
    if (keep && keep.checked) await actions['export-backup']();
    const r = S.importBackup(obj); pendingBackup = null; closeAllSheets();
    if (r.ok) { sfx.pay && sfx.pay(); toast('تم استيراد النسخة محلياً'); SY.syncNow(); nav.go('/home'); } else toast(r.err || 'تعذّر الاستيراد');
  },
  'lock-open': () => openLockSettings(),
  'sync-now': () => { SY.syncNow({ loud: true }); toast('جارٍ المزامنة…'); },
  'sync-retry': () => { SY.syncNow({ loud: true }); },
  logout: async () => { if (await confirmBox({ title: 'تسجيل الخروج؟', text: 'تُمسح بيانات هذا الجهاز، وعند الدخول مجددًا تُسحب من السحابة.', ok: 'خروج' })) { await SY.logout(); nav.go('/home'); } },
  'setup-open': () => openSheet(`<form data-form="setup"><h3 class="sh-title">إنشاء المساحة والمدير</h3>
    <p class="hint">تُنفَّذ مرة واحدة فقط من جهاز المدير (حسن). بعدها ينشئ المشرفين من «المزيد ← إدارة المشرفين».</p>
    <label class="field"><span>اسم المولدة / المساحة</span><input name="name" autocomplete="off"></label>
    <label class="field"><span>اسمك</span><input name="display" autocomplete="off" required></label>
    <label class="field"><span>اسم المستخدم (إنجليزي)</span><input name="username" dir="ltr" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off" required></label>

    <button class="btn primary block lg" type="submit">إنشاء</button></form>`),
  'user-add': () => openSheet(`<form data-form="user-new"><h3 class="sh-title">مشرف جديد</h3>
    <label class="field"><span>الاسم الذي يظهر في السجلات</span><input name="display" autocomplete="off" required autofocus></label>
    <label class="field"><span>اسم المستخدم (إنجليزي)</span><input name="username" dir="ltr" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off" required></label>

    <details class="adv"><summary>${icon('shield')}الصلاحيات (كلها مفعّلة تلقائيًا)</summary>${permRows({})}</details>
    <p class="hint">يُحفظ المشرف على هذا الجهاز فقط.</p>
    <button class="btn primary block lg" type="submit">إنشاء الحساب</button></form>`),
  'user-menu': (el) => {
    const x = (SY.teamList() || []).find((u) => u.id === el.dataset.id); if (!x) return;
    menuSheet(x.display, [menuItem('shield', 'الصلاحيات', 'user-perms', `data-id="${x.id}"`), menuItem('edit', 'تعديل الاسم', 'user-rename', `data-id="${x.id}"`), menuItem(x.active ? 'x' : 'check', x.active ? 'إيقاف الحساب' : 'تفعيل الحساب', 'user-toggle', `data-id="${x.id}"`, x.active)]);
  },
  'user-rename': (el) => { const x = SY.teamList().find((u) => u.id === el.dataset.id); promptSheet({ title: 'تعديل الاسم', label: 'الاسم', value: x.display, onSave: (v) => { SY.updateUser(x.id, { display: v.trim() }).then(() => toast('تم الحفظ')).catch((e) => toast(e.message)); } }); },
  'user-pass': (el) => promptSheet({ title: 'كلمة مرور جديدة', label: 'كلمة المرور (6 أحرف فأكثر)', hint: 'سيُسجَّل خروج المشرف من أجهزته ويدخل بالكلمة الجديدة.', onSave: (v) => { SY.updateUser(el.dataset.id, { password: v.trim() }).then(() => toast('تم تغيير كلمة المرور')).catch((e) => toast(e.message)); } }),
  'user-toggle': async (el) => { const x = SY.teamList().find((u) => u.id === el.dataset.id); if (x.active && !(await confirmBox({ title: `إيقاف ${x.display}؟`, text: 'لن يستطيع الدخول أو المزامنة حتى تعيد تفعيله.', ok: 'إيقاف', danger: true }))) return; SY.updateUser(x.id, { active: !x.active }).then(() => toast(x.active ? 'تم الإيقاف' : 'تم التفعيل')).catch((e) => toast(e.message)); },
  'req-resend': (el) => RQ.resend(el.dataset.id),
  back: () => nav.back(),
  go: (el) => nav.go(el.dataset.to),
  'sheet-close': () => closeSheet(),
  search: () => pickSubscriber((s) => nav.go(`/sub/${s.id}`), 'بحث عن مشترك'),
  ym: (el) => { ui.ym = ymAdd(ui.ym, +el.dataset.d); nav.rerender(); },
  year: (el) => { ui.year += +el.dataset.d; nav.rerender(); },
  phase: (el) => { ui.phase[el.dataset.gen] = el.dataset.id; nav.rerender(); },
  filter: (el) => { ui.filter = el.dataset.k; nav.rerender(); },
  gfilter: (el) => { ui.gfilter = el.dataset.k; nav.rerender(); },
  pfilter: (el) => { ui.pfilter = el.dataset.k; nav.rerender(); },
  dfilter: (el) => { ui.dfilter = el.dataset.k; ui.limit = 60; nav.rerender(); },
  'disc-open': () => discSheet(),
  'pause-open': (el) => pauseSheet(el.dataset.id, el.dataset.ym),
  'notes-tab': (el) => { ui.notesTab = el.dataset.k; nav.rerender(); },
  'more-subs': () => { ui.limit += 60; nav.rerender(); },
  'open-sub': (el) => { if (el.classList.contains('srow')) ui.openedSub = { id: el.dataset.id, top: el.getBoundingClientRect().top }; nav.go(`/sub/${el.dataset.id}`); },
  tile: (el) => {
    const { id, ym } = el.dataset; const s = S.ix().sub.get(id);
    const k = S.monthState(s, ym);
    if (k === 'before') return toast('هذا الشهر قبل بداية حساب المشترك');
    if (k === 'off') return toast('هذا الحساب بلا أمبيرية محتسبة (بدون أمبيرية أو مجانية)، فلا يُحاسَب.');
    if (k === 'nosub') return toast(`غير مشترك في هذا الشهر${s.nonsub[ym] ? ': ' + s.nonsub[ym] : ''}`);
    if (k === 'xfer') return xferCancelAsk(s, ym);
    if (k === 'paused') return SY.can('subs') ? pauseSheet(id, ym) : toast('الجوزة موقوفة في هذا الشهر');
    if (!SY.can('pay')) return toast('ليست لديك صلاحية التسديد');
    if (k !== 'paid' && S.monthDue(s, ym) <= 0) return toast(noPriceMsg(ym));
    if (k === 'paid') return toast('اضغط مطولًا (ثانيتين) لإلغاء تسديد هذا الشهر', { quiet: true });
    const ok = S.unpaidMonths(s).includes(ym) || [1, 2, 3].map((i) => ymAdd(ymNow(), i)).includes(ym);
    if (!ok) return toast('اضغط مطولًا (ثانيتين) لتسديد هذا الشهر مقدّمًا', { quiet: true });
    paySheet(id, ym);
  },
  'price-edit': (el) => { if (SY.isManager()) priceSheet(el.dataset.ym); },
  'price-clear': (el) => { if (SY.isManager()) { S.clearPrice(el.dataset.ym); toast('أُزيل تحديد التسعيرة'); } },
  'snd-play': (el) => sfx.preview(el.dataset.id),
  'update-check': async (el) => {
    toast('جارٍ البحث عن تحديث…');
    try {
      const u = await checkUpdate();
      if (u.newer) updateSheet(u); else toast(`أنت على آخر إصدار (${currentBuild() || u.build})`);
    } catch (e) { toast('تعذّر الاتصال بـ GitHub'); }
  },
  'add-special': () => specialSheet(),
  'log-open': (el) => logSheet(el.dataset.id),
  'share-receipt': (el) => shareReceipt(el.dataset.id),
  'share-debt': (el) => shareDebt(el.dataset.id),
  'price-bulk': () => { if (SY.isManager()) bulkPriceSheet(); },
  'add-credit': (el) => debtSheet({ subId: el.dataset.id, kind: 'credit' }),
  'pay-credit': (el) => debtSheet({ subId: el.dataset.id, kind: 'refund' }),
  'debt-edit': (el) => debtEditSheet(el.dataset.id),
  'debt-del': async (el) => {
    const e = S.live('debts').find((x) => x.id === el.dataset.id); if (!e) return;
    if (await confirmBox({ title: 'حذف هذا القيد؟', text: 'يُحذف من رصيد المشترك (للتصحيح عند الخطأ).', ok: 'حذف', danger: true })) {
      S.upd('debts', e.id, { deleted: true }); S.logAct(`حذف قيد (${DEBT_TITLES[e.kind] || 'دين'} ${fmtNum(e.amount)}) — ${S.ix().sub.get(e.subId)?.name || ''}`, e.subId, 'debt'); toast('تم الحذف');
    }
  },
  'void-receipt': async (el) => {
    if (await confirmBox({ title: 'إلغاء هذا الوصل؟', text: 'يُخصم مبلغه من أشهره ويُسجَّل وصل إلغاء. استعمله عند الخطأ فقط.', ok: 'إلغاء الوصل', danger: true })) {
      const prev = S.voidReceipt(el.dataset.id); if (prev) toast('أُلغي الوصل', { undo: () => S.restoreRecords(prev), snd: 'cancel' });
    }
  },
  'tbl-year': (el) => { ui.tyear += +el.dataset.d; nav.rerender(); },
  'tbl-zoom': (el) => zoomBy(+el.dataset.f),
  'tbl-fit': () => fitView(),
  'tbl-edit': () => { ui.tblEdit = !ui.tblEdit; nav.rerender(); },
  'tbl-search': () => { ui.tsearch = !(ui.tsearch || ui.tq); if (!ui.tsearch) ui.tq = ''; nav.rerender(); if (ui.tsearch) setTimeout(() => { const i = document.getElementById('tq'); if (i) i.focus(); }, 60); },
  'tbl-pay': (el) => { const s = S.ix().sub.get(el.dataset.id); const prev = S.payMonths(s.id, [el.dataset.ym]); if (!prev) return toast(noPriceMsg(el.dataset.ym)); toast(`تم تسديد ${ymLabel(el.dataset.ym)} — ${s.name}${crNote(prev)}`, { undo: () => S.restoreRecords(prev), extra: printExtra(prev.__receipt, autoWillPrint()), snd: 'pay' }); autoPrintReceipt(prev.__receipt); },
  'tbl-partial': (el) => paySheet(el.dataset.id, el.dataset.ym),
  'tbl-cancel': (el) => { const s = S.ix().sub.get(el.dataset.id); const prev = S.unpayMonth(s.id, el.dataset.ym); if (prev) toast(`أُلغي تسديد ${ymLabel(el.dataset.ym)}`, { undo: () => S.restoreRecords(prev), snd: 'cancel' }); },
  'print-sub': (el) => printMenu(el.dataset.id),
  'print-statement': (el) => printStatement(el.dataset.id),
  'print-receipt': (el) => printReceipt(el.dataset.id),
  'print-debt': (el) => printDebt(el.dataset.id),
  'printer-pick': () => pickPrinter(() => nav.rerender()),
  'printer-test': () => printTest(),
  'toggle-autoprint': () => S.setSetting('autoPrint', S.settings().autoPrint === false),
  'watch-toggle': async () => {
    const on = S.settings().watch === false;
    S.setSetting('watch', on);
    if (on) { const r = await startWatch({ ask: true }); toast(r === 'ok' ? 'تم تفعيل التنبيهات' : 'لم يُمنح إذن الإشعارات. فعّله من إعدادات إشعارات الهاتف'); } else { stopWatch(); toast('أُوقفت التنبيهات خارج التطبيق'); }
  },
  'power-request': () => power.request(),
  autostart: async () => { const r = await power.autostart(); if (!r.opened) toast('افتح إعدادات التطبيق ← البطارية، واسمح بالتشغيل التلقائي والعمل في الخلفية'); },
  'notif-settings': () => power.notifSettings(),
  'app-settings': () => power.appSettings(),
  'user-perms': (el) => { const x = (SY.teamList() || []).find((u) => u.id === el.dataset.id); if (x) permsSheet(x); },
  pyear: (el) => { ui.pyear += +el.dataset.d; nav.rerender(); },
  'toggle-sound': () => { S.setSetting('sound', S.settings().sound === false); if (S.settings().sound !== false) sfx.preview('tap'); },
  'toggle-haptic': () => { S.setSetting('haptic', S.settings().haptic === false); if (S.settings().haptic !== false) haptic('success'); },
  'quick-pay': (el) => quickPay(el.dataset.id),
  pay: (el) => paySheet(el.dataset.id),
  'pay-pick': () => pickSubscriber((s) => paySheet(s.id), 'من الذي دفع؟'),
  'add-gen': () => generatorSheet(),
  'add-cab': (el) => cabinetSheet({ phaseId: el.dataset.id }),
  'add-sub': (el) => subSheet({ cabinetId: el.dataset.cab }),
  'import-sub': () => importSheet(),
  'phone-edit': (el) => phoneSheet(el.dataset.id),
  'export-contacts': () => exportContacts(),
  'import-edit': () => importedPicker(),
  'add-partner': (el) => { const c = S.ix().conn.get(el.dataset.conn); subSheet({ cabinetId: c.cabinetId, connectionId: c.id }); },
  'edit-sub': (el) => subSheet({ subId: el.dataset.id }),
  'add-note': (el) => noteSheet({ subId: el.dataset.id }),
  'add-debt': (el) => (el.dataset.id ? debtSheet({ subId: el.dataset.id, kind: 'debt' }) : pickSubscriber((s) => debtSheet({ subId: s.id, kind: 'debt' }), 'على من الدين؟')),
  'pay-debt': (el) => debtSheet({ subId: el.dataset.id, kind: 'payment' }),
  'debt-transfer': (el) => transferStart(el.dataset.id),
  'xfer-cancel': (el) => xferCancel(el.dataset.xid),
  'note-done': (el) => { const n = S.raw().notes.find((x) => x.id === el.dataset.id); S.upd('notes', n.id, { done: !n.done, doneAt: Date.now(), doneBy: S.actor() }); S.logAct(`${n.done ? 'أُعيد فتح' : 'أُنهيت'} ملاحظة: ${n.text.length > 50 ? n.text.slice(0, 50) + '…' : n.text}`, n.subId, 'note'); toast(n.done ? 'أُنهيت الملاحظة' : 'أُعيد فتحها'); },
  'note-del': async (el) => { if (await confirmBox({ title: 'حذف الملاحظة؟', ok: 'حذف', danger: true })) S.upd('notes', el.dataset.id, { deleted: true }); },
  'gen-menu': (el) => {
    const id = el.dataset.id;
    menuSheet('خيارات المولدة', [menuItem('edit', 'تعديل الاسم والسعة', 'edit-gen', `data-id="${id}"`), menuItem('list', 'تعديل أسماء الفيزات', 'edit-phases', `data-id="${id}"`), menuItem('plus', 'إضافة فيز جديدة', 'add-phase', `data-id="${id}"`), menuItem('trash', 'حذف المولدة', 'del-gen', `data-id="${id}"`, true)]);
  },
  'edit-gen': (el) => generatorSheet(S.ix().gen.get(el.dataset.id)),
  'edit-phases': (el) => phasesSheet(el.dataset.id),
  'add-phase': (el) => addPhaseSheet(el.dataset.id),
  'del-gen': async (el) => { if (noSubsGuard(S.subsOfGen(el.dataset.id).length)) return; if (await confirmBox({ title: 'حذف المولدة؟', text: 'سيُحذف كل ما تحتها: الفيزات والكابينات والمشتركون.', ok: 'حذف', danger: true })) { S.removeEntity('generators', el.dataset.id); nav.go('/home'); } },
  'cab-menu': (el) => {
    const id = el.dataset.id;
    menuSheet('خيارات الكابينة', [menuItem('edit', 'تعديل الاسم', 'edit-cab', `data-id="${id}"`), menuItem('list', 'إدخال سريع إلى هذه الكابينة', 'go', 'data-to="/import"'), menuItem('trash', 'حذف الكابينة', 'del-cab', `data-id="${id}"`, true)]);
  },
  'edit-cab': (el) => cabinetSheet({ cab: S.ix().cab.get(el.dataset.id) }),
  'del-cab': async (el) => { if (noSubsGuard(S.subsOfCab(el.dataset.id).length)) return; if (await confirmBox({ title: 'حذف الكابينة؟', text: 'سيُحذف مشتركوها أيضًا.', ok: 'حذف', danger: true })) { S.removeEntity('cabinets', el.dataset.id); nav.back(); } },
  'conn-menu': (el) => connSheet(el.dataset.id),
  'del-conn': async (el) => { if (noSubsGuard(S.subsOfConn(el.dataset.id).length)) return; if (await confirmBox({ title: 'حذف الجوزة؟', text: 'سيُحذف كل مشتركيها.', ok: 'حذف', danger: true })) S.removeEntity('connections', el.dataset.id); },
  'sub-menu': (el) => {
    const id = el.dataset.id; const s = S.ix().sub.get(id);
    menuSheet(s.name, [
      menuItem('plus', 'إضافة شريك على نفس الجوزة', 'add-partner', `data-conn="${s.connectionId}"`),
      menuItem('pause', s.active === false ? 'إعادة تفعيل المشترك' : 'إيقاف / استئناف المشترك', s.active === false ? 'toggle-active' : 'pause-open', `data-id="${id}"`),
      SY.isManager() ? menuItem('trash', 'حذف المشترك', 'del-sub', `data-id="${id}"`, true)
        : menuItem('send', 'إرسال طلب الحذف إلى المدير', 'req-del-sub', `data-id="${id}"`, true)]);
  },
  'toggle-active': (el) => { const s = S.ix().sub.get(el.dataset.id); S.upd('subscribers', s.id, { active: s.active === false }); S.logAct(`${s.active === false ? 'تفعيل' : 'إيقاف'} مشترك: ${s.name}`, s.id, 'sub'); },
  // حذف المشترك للمدير فقط وبعد معادلة رياضية بسيطة للتأكيد؛ المشرف يرسل «طلب حذف» يصل المدير في الدردشة
  'del-sub': async (el) => { const s = S.ix().sub.get(el.dataset.id); if (s && await mathBox({ title: `حذف ${s.name}؟`, text: 'سيُحذف سجله وأشهره.', ok: 'حذف' })) { S.removeSubscriber(s.id); nav.back(); } },
  'req-del-sub': async (el) => {
    const s = S.ix().sub.get(el.dataset.id); if (!s) return;
    const mgr = S.managerProfile();
    if (!mgr) return toast('تعذّر الوصول للمدير الآن. تأكد من الاتصال ثم أعد المحاولة');
    if (S.pendingDelReq(s.id)) return toast('طلب حذف هذا المشترك أُرسل من قبل وبانتظار قرار المدير');
    if (await confirmBox({ title: `طلب حذف ${s.name}`, text: 'المشرف لا يحذف المشتركين بنفسه. سيصل طلبك إلى المدير في الدردشة وهو من يقرّر.', ok: 'إرسال طلب الحذف إلى المدير' })) {
      S.sendChat(mgr.id, `طلب حذف المشترك: ${s.name}`, { type: 'delsub', subId: s.id, subName: s.name, status: 'pending' });
      toast('أُرسل طلب الحذف إلى المدير', { extra: [{ label: 'فتح الدردشة', ic: 'chat', fn: () => nav.go(`/chat/${mgr.id}`) }] });
    }
  },
  'req-confirm': async (el) => {
    const m = S.chatMsg(el.dataset.id); if (!m || !m.req || m.req.status !== 'pending') return;
    const s = S.ix().sub.get(m.req.subId);
    if (!s) { S.setReq(m.id, { status: 'done' }); return toast('المشترك محذوف مسبقًا'); }
    if (await mathBox({ title: `حذف ${s.name}؟`, text: `بطلب من ${m.fromName || 'المشرف'}. سيُحذف سجله وأشهره.`, ok: 'تأكيد الحذف' })) {
      S.removeSubscriber(s.id); S.setReq(m.id, { status: 'done' });
      toast(`تم حذف ${s.name}`);
    }
  },
  'req-reject': async (el) => {
    const m = S.chatMsg(el.dataset.id); if (!m || !m.req || m.req.status !== 'pending') return;
    S.setReq(m.id, { status: 'rejected' });
    S.sendChat(m.from, `رُفض طلب حذف المشترك «${m.req.subName}».`);
    toast('رُفض الطلب');
  },
  'set-user': () => promptSheet({ title: 'اسمك', label: 'الاسم', value: S.settings().user, onSave: (v) => { if (!v.trim()) { toast('اكتب اسمًا'); return false; } S.setSetting('user', v.trim()); } }),
  'cycle-theme': () => { const o = ['auto', 'light', 'dark']; S.setSetting('theme', o[(o.indexOf(S.settings().theme) + 1) % 3]); },
  'seed-demo': async () => { if (!S.generators().length || await confirmBox({ title: 'تحميل بيانات تجريبية؟', text: 'ستُضاف إلى بياناتك الحالية.', ok: 'تحميل' })) { S.seedDemo(); nav.go('/home'); toast('تم تحميل بيانات تجريبية'); } },
};

/* ───── الملف الشخصي والدردشة وتسليم التطبيق ───── */
forms.chat = (fd, form) => {
  const body = String(fd.get('body') || '').trim(); if (!body) return;
  const to = form.dataset.to; S.sendChat(to, body);
  form.querySelector('input').value = ''; form.querySelector('input').focus();
  const l = document.getElementById('chat-list');
  if (l) { l.innerHTML = chatListHtml(to); applyDigits(l); window.scrollTo(0, document.body.scrollHeight); }
};
forms.handover = async (fd, form) => {
  if (String(fd.get('ok')).trim() !== 'تصفير') return toast('اكتب كلمة «تصفير» للتأكيد');
  const pw = String(fd.get('pw') || '').trim(); if (pw.length < 6) return toast('كلمة المرور 6 أحرف فأكثر');
  const keep = fd.get('keep') !== null;
  const dels = [...fd.keys()].filter((k) => k.startsWith('del_')).map((k) => k.slice(4));
  if (!(await confirmBox({ title: 'تصفير التطبيق؟', text: 'تُحذف كل البيانات من كل الأجهزة ولا يمكن التراجع.', ok: 'تصفير نهائي', danger: true }))) return;
  const btn = form.querySelector('[type=submit]'); btn.disabled = true;
  const u = SY.user(); const step = (t) => { btn.lastChild.textContent = t; };
  try {
    step('حذف الحسابات…'); for (const id of dels) await SY.userDelete(id);
    step('تصفير البيانات…'); await SY.workspaceReset(keep);
    step('تغيير كلمة المرور…'); await SY.rotatePassword(pw);
    const c = { name: u.display, username: u.username, password: pw };
    ui.hvPw = ''; toast('تم التصفير'); nav.go('/more');
    setTimeout(() => printCred(c), 350);
  } catch (e) { toast(e.message || 'تعذّر التنفيذ'); btn.disabled = false; }
};

export function handleSubmit(form) {
  const name = form.dataset.form;
  const fn = forms[name];
  if (!fn) return;
  fn(new FormData(form), form);
}
export { closeAllSheets };
