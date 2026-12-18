// قفل التطبيق: يُفتح ببصمة الإصبع أو نمط/رمز الهاتف المسجّل في إعدادات أندرويد (BiometricPrompt)،
// وإن لم يكن للهاتف قفل أصلًا فبرمز خاص بالتطبيق (4–6 أرقام) محفوظ مجزّأً على هذا الجهاز فقط.
// الإعداد على الجهاز (localStorage) لا في السحابة، ولا يُمسح مع بيانات الحساب.
import { esc } from './util.js';
import { icon, openSheet, closeSheet, toast, confirmBox } from './ui.js';
import { haptic } from './fx.js';

const KEY = 'gl.lock'; const FAILK = 'gl.lockfail';
const GRACE = [[0, 'فورًا'], [60, 'بعد دقيقة'], [300, 'بعد 5 دقائق']];
const DEF = { on: false, mode: 'device', grace: 60, pin: null };
const read = () => { try { return { ...DEF, ...(JSON.parse(localStorage.getItem(KEY) || 'null') || {}) }; } catch (e) { return { ...DEF }; } };
const write = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* لا شيء */ } };
export const lockOn = () => !!read().on;
export const lockSummary = () => {
  const c = read(); if (!c.on) return 'متوقف';
  return `مفعّل · ${(GRACE.find((g) => g[0] === c.grace) || GRACE[1])[1]} · ${c.mode === 'pin' ? 'رمز خاص بالتطبيق' : 'بصمة أو رمز الهاتف'}`;
};

/* ───── جسر أندرويد ───── */
const W = () => { const C = window.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.GLPower; };
// هل للهاتف قفل (بصمة مسجّلة أو نمط أو رمز أو كلمة سر)؟
async function deviceSecure() { const w = W(); if (!w || !w.authState) return false; try { return !!(await w.authState()).secure; } catch (e) { return false; } }
let authing = false;
async function nativeAuth(title, subtitle) {
  const w = W(); if (!w || !w.authenticate) return false;
  authing = true;
  try { const r = await w.authenticate({ title, subtitle: subtitle || '' }); return !!(r && r.ok); } catch (e) { return false; } finally { setTimeout(() => { authing = false; }, 600); }
}

/* ───── الرمز الخاص بالتطبيق ───── */
async function hashPin(pin, salt) {
  const s = `${salt}:${pin}`;
  if (window.crypto && crypto.subtle) {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 5381; for (const ch of s) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return `x${h}`;
}
const newSalt = () => [...(window.crypto ? crypto.getRandomValues(new Uint8Array(12)) : Array.from({ length: 12 }, () => Math.floor(Math.random() * 256)))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function makePin(pin) { const salt = newSalt(); return { salt, hash: await hashPin(pin, salt), len: pin.length }; }
async function checkPin(pin) { const c = read(); return !!(c.pin && (await hashPin(pin, c.pin.salt)) === c.pin.hash); }
// محاولات خاطئة كثيرة = انتظار 30 ثانية (يبقى عبر إعادة تشغيل التطبيق)
const fails = () => { try { return JSON.parse(localStorage.getItem(FAILK) || '{}'); } catch (e) { return {}; } };
const setFails = (o) => { try { localStorage.setItem(FAILK, JSON.stringify(o)); } catch (e) { /* لا شيء */ } };
const waitLeft = () => Math.max(0, Math.ceil(((fails().until || 0) - Date.now()) / 1000));
async function tryPin(pin) {
  if (waitLeft() > 0) return { ok: false, wait: waitLeft() };
  if (await checkPin(pin)) { setFails({}); return { ok: true }; }
  const n = (fails().n || 0) + 1;
  if (n >= 5) { setFails({ n: 0, until: Date.now() + 30000 }); return { ok: false, wait: 30 }; }
  setFails({ n }); return { ok: false, left: 5 - n };
}

/* ───── شاشة القفل ───── */
let el = null; let locked = false; let buf = ''; let msg = ''; let hiddenAt = 0; let busy = false;
const html = () => document.documentElement;
export const isLocked = () => locked;

function paint() {
  if (!el) return;
  const c = read();
  const logo = `<div class="w-logo lk-logo">${icon('bolt')}</div><h1>حسابات المولدة</h1><p class="lk-sub">التطبيق مقفل</p>`;
  if (c.mode === 'pin' && c.pin) {
    const dots = Array.from({ length: c.pin.len }, (_, i) => `<i class="${i < buf.length ? 'on' : ''}"></i>`).join('');
    const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-silent="1" data-k="${n}">${n}</button>`).join('');
    el.innerHTML = `${logo}<div class="lk-dots" dir="ltr">${dots}</div><p class="lk-msg" id="lk-msg">${esc(msg)}</p>
      <div class="lk-pad" dir="ltr">${keys}<span></span><button type="button" data-silent="1" data-k="0">0</button><button type="button" data-silent="1" data-k="del" aria-label="حذف">⌫</button></div>`;
  } else {
    el.innerHTML = `${logo}<button class="btn primary lg lk-go" type="button" data-silent="1" data-k="auth">${icon('lock')}فتح التطبيق</button><p class="lk-msg" id="lk-msg">${esc(msg)}</p><p class="lk-hint">بالبصمة أو نمط/رمز الهاتف</p>`;
  }
}
async function onKey(k) {
  if (busy) return;
  if (k === 'auth') return promptDevice();
  const c = read(); if (!(c.pin && c.pin.len)) return;
  if (k === 'del') buf = buf.slice(0, -1);
  else if (/^\d$/.test(k) && buf.length < c.pin.len) buf += k;
  msg = ''; paint();
  if (buf.length === c.pin.len) {
    busy = true;
    const r = await tryPin(buf); busy = false;
    if (r.ok) return unlock();
    haptic('warn'); buf = '';
    msg = r.wait ? `محاولات كثيرة. انتظر ${r.wait} ثانية` : `الرمز غير صحيح (تبقّى ${r.left})`;
    paint(); const d = el && el.querySelector('.lk-dots'); if (d) { d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake'); }
  }
}
async function promptDevice() {
  if (busy) return; busy = true;
  try {
    if (!(await deviceSecure())) {
      // أُزيل قفل الهاتف بعد تفعيل القفل: لا نحبس المستخدم خارج تطبيقه، ونُنبّهه ليضبط رمزًا للتطبيق
      unlock(); setTimeout(() => toast('قفل الهاتف غير مفعّل. اضبط رمزًا للتطبيق من «المزيد ← قفل التطبيق»'), 600); return;
    }
    const ok = await nativeAuth('فتح حسابات المولدة', 'أكّد هويتك لفتح التطبيق');
    if (ok) return unlock();
    msg = 'لم يتم التحقق. اضغط «فتح التطبيق» للمحاولة'; paint();
  } finally { busy = false; }
}
function unlock() {
  locked = false; buf = ''; msg = ''; hiddenAt = 0;
  html().classList.remove('locked', 'cover');
  if (el) { el.remove(); el = null; }
}
export function lockNow() {
  if (!lockOn() || locked) return;
  locked = true; buf = ''; msg = '';
  html().classList.add('locked');
  el = document.createElement('div'); el.id = 'lock'; document.body.appendChild(el);
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) onKey(b.dataset.k); });
  paint();
  if (read().mode !== 'pin') setTimeout(promptDevice, 350);
}

// يُستدعى في أول الإقلاع: يقفل فورًا، ويقفل عند الرجوع من الخلفية بعد المهلة المختارة
export function initLock() {
  document.addEventListener('keydown', (e) => {
    if (!locked) return;
    if (/^\d$/.test(e.key)) onKey(e.key); else if (e.key === 'Backspace') onKey('del'); else if (e.key === 'Enter' && read().mode !== 'pin') onKey('auth');
  });
  document.addEventListener('visibilitychange', () => {
    if (!lockOn() || authing) return;
    if (document.hidden) { hiddenAt = Date.now(); if (!locked) html().classList.add('cover'); } // غطاء فوري: لا يظهر المحتوى في قائمة التطبيقات الأخيرة
    else if (!locked) {
      if (hiddenAt && Date.now() - hiddenAt >= read().grace * 1000) lockNow();
      html().classList.remove('cover');
    }
  });
  if (lockOn()) lockNow();
}

/* ───── الإعدادات (المزيد ← قفل التطبيق) ───── */
// تأكيد هوية المستخدم قبل إيقاف القفل أو تغيير الرمز
async function verify() {
  const c = read();
  if (c.mode === 'pin') return !!(await askPin('أدخل رمز التطبيق الحالي', async (p) => (await tryPin(p)).ok));
  return nativeAuth('تأكيد الهوية', 'لتعديل إعدادات قفل التطبيق');
}
// نافذة إدخال رمز: onCheck(pin) تُرجع true للقبول
function askPin(title, onCheck, { confirmField = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const wrap = openSheet(`<form id="pin-f" autocomplete="off"><h3 class="sh-title">${esc(title)}</h3>
      <label class="field"><span>${confirmField ? 'الرمز الجديد (4 إلى 6 أرقام)' : 'الرمز'}</span><input id="pin-a" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" dir="ltr" autocomplete="off" autofocus></label>
      ${confirmField ? '<label class="field"><span>أعد كتابة الرمز</span><input id="pin-b" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" dir="ltr" autocomplete="off"></label>' : ''}
      <p class="lk-err" id="pin-e" style="color:var(--bad);min-height:20px;font-size:13px"></p>
      <div class="btn-row"><button class="btn primary grow" type="submit">تأكيد</button><button class="btn ghost grow" type="button" data-no>إلغاء</button></div></form>`);
    const fin = (v) => { if (done) return; done = true; closeSheet(); resolve(v); };
    const err = (t) => { wrap.querySelector('#pin-e').textContent = t; haptic('warn'); };
    wrap.querySelector('[data-no]').onclick = () => fin(null);
    wrap.querySelector('.scrim').addEventListener('click', () => { if (!done) { done = true; resolve(null); } });
    wrap.querySelector('#pin-f').addEventListener('submit', async (e) => {
      e.preventDefault();
      const a = wrap.querySelector('#pin-a').value.replace(/\D/g, '');
      if (confirmField) {
        if (a.length < 4) return err('الرمز من 4 إلى 6 أرقام');
        if (a !== wrap.querySelector('#pin-b').value.replace(/\D/g, '')) return err('الرمزان غير متطابقين');
        return fin(a);
      }
      if (!a) return err('اكتب الرمز');
      if (await onCheck(a)) return fin(a);
      err(waitLeft() > 0 ? `محاولات كثيرة. انتظر ${waitLeft()} ثانية` : 'الرمز غير صحيح');
    });
  });
}

async function enable() {
  const c = read();
  if (await deviceSecure()) {
    if (!(await nativeAuth('تفعيل قفل التطبيق', 'أكّد هويتك لتفعيل القفل'))) return toast('لم يتم التأكيد');
    write({ ...c, on: true, mode: 'device', pin: null });
  } else {
    // لا بصمة ولا نمط ولا رمز على الهاتف (أو المتصفح): رمز خاص بالتطبيق
    const pin = await askPin('رمز التطبيق', null, { confirmField: true }); if (!pin) return;
    write({ ...c, on: true, mode: 'pin', pin: await makePin(pin) });
  }
  haptic('success'); toast('تم تفعيل قفل التطبيق');
}

export function openLockSettings() {
  const wrap = openSheet('<div id="lk-body"></div>');
  const body = wrap.querySelector('#lk-body');
  const draw = () => {
    const c = read();
    body.innerHTML = `<h3 class="sh-title">قفل التطبيق</h3>
      <div class="card list" style="box-shadow:none;padding:0">
        <button class="set" type="button" data-lk="toggle" data-silent="1">${icon('lock', 'set-ic')}<div class="grow"><b>قفل التطبيق</b><small>${c.on ? (c.mode === 'pin' ? 'مفعّل برمز خاص بالتطبيق' : 'مفعّل ببصمة أو رمز الهاتف') : 'متوقف'}</small></div><span class="sw ${c.on ? 'on' : ''}"></span></button>
      </div>
      ${c.on ? `<div class="field" style="margin-top:14px"><span>يُقفل التطبيق</span><div class="mchips">${GRACE.map(([s, t]) => `<label class="mchip"><input type="radio" name="grace" value="${s}" ${c.grace === s ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></div>
      ${c.mode === 'pin' ? `<button class="btn soft block" type="button" data-lk="change" data-silent="1">${icon('edit')}تغيير الرمز</button>` : ''}` : ''}
      <p class="hint" style="margin-top:12px">${c.mode === 'pin' && c.on
        ? 'هاتفك بلا قفل، لذا يُستعمل رمز خاص بالتطبيق على هذا الهاتف فقط. إن نسيته: امسح بيانات التطبيق من إعدادات الهاتف ثم سجّل الدخول من جديد (بياناتك محفوظة في السحابة).'
        : 'يُفتح التطبيق بالبصمة أو بنمط/رمز الهاتف المسجّل في إعدادات الهاتف. وإن لم يكن للهاتف قفل يُطلب منك رمز خاص بالتطبيق. الإعداد خاص بهذا الهاتف فقط.'}</p>`;
  };
  draw();
  wrap.addEventListener('change', (e) => { const r = e.target.closest('input[name=grace]'); if (r) { write({ ...read(), grace: Number(r.value) }); draw(); } });
  wrap.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-lk]'); if (!b) return;
    if (b.dataset.lk === 'toggle') {
      if (read().on) {
        if (!(await confirmBox({ title: 'إيقاف قفل التطبيق؟', text: 'سيُفتح التطبيق دون بصمة أو رمز.', ok: 'إيقاف', danger: true }))) return;
        if (!(await verify())) return toast('لم يتم التأكيد');
        write({ ...read(), on: false }); toast('تم إيقاف القفل');
      } else await enable();
      draw();
    } else if (b.dataset.lk === 'change') {
      if (!(await verify())) return toast('لم يتم التأكيد');
      const pin = await askPin('رمز التطبيق الجديد', null, { confirmField: true }); if (!pin) return;
      write({ ...read(), pin: await makePin(pin) }); toast('تم تغيير الرمز'); draw();
    }
  });
}
