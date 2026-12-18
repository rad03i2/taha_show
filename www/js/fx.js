// المؤثرات: أصوات مسجّلة (ملفات WAV في www/sounds) تُحمَّل وتُفكّ في الذاكرة مرة واحدة عند الإقلاع
// ثم تُشغَّل فورًا بـ WebAudio (زمن استجابة منخفض)، إضافةً إلى الاهتزاز اللمسي.
import { settings } from './store.js';

// الأصوات الخمسة المعتمدة (الملفات مقصوصة الصمت من الطرفين ومضبوطة ألا تتجاوز -1 dBFS)
export const SOUNDS = [
  { id: 'tap', file: 'touch', t: 'اللمس', d: 'عند الضغط على الأزرار والعناصر', ic: 'bolt' },
  { id: 'pay', file: 'payment_success', t: 'نجاح التسديد', d: 'عند اكتمال الضغط المطوّل وظهور علامة الصح', ic: 'check' },
  { id: 'cancel', file: 'payment_failed', t: 'إلغاء التسديد', d: 'عند إلغاء تسديد شهر', ic: 'undo' },
  { id: 'added', file: 'subscriber_added', t: 'إضافة مشترك', d: 'عند اكتمال إضافة مشترك', ic: 'user' },
  { id: 'notify', file: 'notification', t: 'الإشعارات', d: 'عند وصول إشعار أو رسالة', ic: 'bell' },
];

let ctx = null;
const bufs = {}; const busy = {};
const soundOn = () => settings().sound !== false;
const hapticOn = () => settings().haptic !== false;
const level = () => Math.max(0.05, Math.min(1, settings().volume ?? 1));

function ac() {
  if (!ctx) {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
    try { ctx = new A({ latencyHint: 'interactive' }); } catch (e) { try { ctx = new A(); } catch (e2) { return null; } }
  }
  if (ctx.state === 'suspended') { try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* لا شيء */ } }
  return ctx;
}

// تحميل وفكّ الملفات الخمسة مسبقًا حتى يبدأ التشغيل لحظة الطلب (ما فشل يُعاد عند الحاجة)
function preload() {
  const c = ac(); if (!c) return;
  SOUNDS.forEach(async (s) => {
    if (bufs[s.id] || busy[s.id]) return; busy[s.id] = true;
    try {
      const r = await fetch(`sounds/${s.file}.wav`);
      const ab = await r.arrayBuffer();
      bufs[s.id] = await new Promise((res, rej) => { const p = c.decodeAudioData(ab, res, rej); if (p && p.catch) p.catch(rej); });
    } catch (e) { /* يُعاد المحاولة لاحقًا */ }
    busy[s.id] = false;
  });
}

let notifyAt = 0; let notifySrc = null;
function play(id, { force = false } = {}) {
  if (!force && !soundOn()) return;
  const c = ac(); const b = bufs[id];
  if (!c || !b) { preload(); return; }
  if (id === 'notify') { // إشعارات متتابعة لا تتراكم فوق بعضها
    const now = performance.now();
    if (notifySrc && now - notifyAt < 1500) return;
    try { if (notifySrc) notifySrc.stop(); } catch (e) { /* لا شيء */ }
    notifyAt = now;
  }
  const src = c.createBufferSource(); src.buffer = b;
  const g = c.createGain(); g.gain.value = level();
  src.connect(g); g.connect(c.destination);
  if (id === 'notify') notifySrc = src;
  src.start(0);
}

let lastTap = 0; let hushUntil = 0;
export const sfx = {
  tap() { if (!soundOn()) return; const n = performance.now(); if (n < hushUntil || n - lastTap < 45) return; lastTap = n; play('tap'); },
  pay() { play('pay'); },
  cancel() { play('cancel'); },
  added() { play('added'); },
  notify() { play('notify'); },
  // يكتم صوت اللمس فترة قصيرة (النقرة التي تلي ضغطة مطوّلة منتهية)
  hush(ms = 700) { hushUntil = performance.now() + ms; },
  // معاينة من شاشة «الأصوات» (تُشغَّل حتى لو كان الصوت العام موقوفًا)
  preview(id) { play(id, { force: true }); },
};

export function haptic(kind = 'light') {
  if (!hapticOn()) return;
  try {
    const H = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics;
    if (H) {
      if (kind === 'success') return void H.notification({ type: 'SUCCESS' });
      if (kind === 'warn') return void H.notification({ type: 'WARNING' });
      return void H.impact({ style: kind === 'medium' ? 'MEDIUM' : 'LIGHT' });
    }
    if (navigator.vibrate) navigator.vibrate(kind === 'success' ? [14, 50, 22] : kind === 'warn' ? [30, 40, 30] : kind === 'medium' ? 18 : 8);
  } catch (e) { /* لا شيء */ }
}

// تجهيز الصوت عند الإقلاع (تحميل الملفات) وتفعيله عند أول لمسة (WebView/المتصفحات تمنعه قبل ذلك)
export function unlockAudio() {
  preload();
  const go = () => { ac(); preload(); document.removeEventListener('pointerdown', go, true); };
  document.addEventListener('pointerdown', go, true);
}

// صوت نقر موحّد لكل عنصر تفاعلي
const TAPPABLE = 'button, a[href], a[data-href], [data-act], .tab, label.mchip, label.tchip';
export function wireTapSounds() {
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest(TAPPABLE);
    if (!t || t.disabled || t.dataset.silent) return;
    sfx.tap();
  }, true);
}
