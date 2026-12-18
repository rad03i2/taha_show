// أدوات مساعدة عامة: معرّفات، تهريب نصوص، تواريخ الأشهر، تنسيق الأرقام
// العملة ثابتة: الدينار العراقي
export const CUR = 'د.ع';

export const uid = () =>
  (globalThis.crypto && crypto.randomUUID)
    ? crypto.randomUUID()
    : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// اختصار أسماء المواقع: «المولدة القديمة» ← «م قديمة»، «فيز 1» ← «ف1»
export const shortGen = (n) => { const t = String(n || '').trim(); const m = t.match(/^(?:ال)?مولدة\s+(.+)$/); return m ? `م ${m[1].replace(/^ال/, '')}` : t; };
export const shortPhase = (n) => String(n || '').trim().replace(/^فيز\s*(?=\S)/, 'ف');

export const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];

export const pad = (n) => String(n).padStart(2, '0');
export const ymOf = (y, m) => `${y}-${pad(m)}`;
export const ymNow = () => { const d = new Date(); return ymOf(d.getFullYear(), d.getMonth() + 1); };
export const ymParse = (s) => { const [y, m] = String(s).split('-').map(Number); return { y, m }; };
export const ymIdx = (s) => { const { y, m } = ymParse(s); return y * 12 + m - 1; };
export const ymFromIdx = (i) => ymOf(Math.floor(i / 12), (i % 12) + 1);
export const ymAdd = (s, n) => ymFromIdx(ymIdx(s) + n);
// الأشهر بأرقام: «2026 / شهر 11»
export const ymLabel = (s) => { const { y, m } = ymParse(s); return `${y} / شهر ${m}`; };
export const ymRange = (a, b) => { const r = []; for (let i = ymIdx(a); i <= ymIdx(b); i++) r.push(ymFromIdx(i)); return r; };

// تحويل الأرقام العربية/الفارسية إلى لاتينية للتحليل
export const normDigits = (s) =>
  String(s ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٫،]/g, '.')
    .replace(/٬/g, '');
export const parseNum = (s) => { const n = parseFloat(normDigits(s).replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : 0; };

/* ───── المبلغ بالحروف (تفقيط الدينار العراقي): 10000 ← «عشرة آلاف دينار عراقي» ───── */
const W_ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const W_TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const W_HUND = ['', 'مئة', 'مئتان', 'ثلاثمئة', 'أربعمئة', 'خمسمئة', 'ستمئة', 'سبعمئة', 'ثمانمئة', 'تسعمئة'];
const W_SCALE = [null, { one: 'ألف', two: 'ألفان', last2: 'ألفا', many: 'آلاف' }, { one: 'مليون', two: 'مليونان', last2: 'مليونا', many: 'ملايين' }, { one: 'مليار', two: 'ملياران', last2: 'مليارا', many: 'مليارات' }];
// 1..999 بالحروف (الآحاد قبل العشرات: خمسة وعشرون)
function below1000(g) {
  const h = Math.floor(g / 100); const r = g % 100; const parts = [];
  if (h) parts.push(W_HUND[h]);
  if (r) parts.push(r < 20 ? W_ONES[r] : (r % 10 ? `${W_ONES[r % 10]} و${W_TENS[Math.floor(r / 10)]}` : W_TENS[r / 10]));
  return parts.join(' و');
}
// يرجع '' للصفر أو غير الرقم. الكسور تُهمل (الدينار الصحيح).
export function amountWords(n) {
  n = Math.floor(Math.abs(Number(n) || 0));
  if (!n || n >= 1e12) return '';
  const groups = []; let rest = n; let idx = 0;
  while (rest > 0) { groups.push({ g: rest % 1000, idx }); rest = Math.floor(rest / 1000); idx++; }
  const out = [];
  for (let k = groups.length - 1; k >= 0; k--) {
    const { g, idx: sc } = groups[k]; if (!g) continue;
    if (sc === 0) { out.push(g === 200 ? 'مئتا' : below1000(g)); continue; } // «مئتا دينار»
    const S = W_SCALE[sc]; const isLast = groups.slice(0, k).every((x) => !x.g); // آخر مجموعة غير صفرية: «ألفا دينار» بدل «ألفان دينار»
    if (g === 1) out.push(S.one);
    else if (g === 2) out.push(isLast ? S.last2 : S.two);
    else if (g === 200) out.push(`مئتا ${S.one}`);
    else if (g % 100 >= 3 && g % 100 <= 10) out.push(`${below1000(g)} ${S.many}`);
    else out.push(`${below1000(g)} ${S.one}`);
  }
  const txt = out.join(' و');
  // اسم العملة حسب آخر مجموعة (الآحاد): دينار واحد · ديناران · دنانير · دينارًا · دينار
  const u = n % 1000; const t = u % 100;
  let cur = 'دينار عراقي';
  if (n < 1000) {
    if (n === 1) return 'دينار عراقي واحد';
    if (n === 2) return 'ديناران عراقيان';
  }
  if (u) { if (t >= 3 && t <= 10) cur = 'دنانير عراقية'; else if (t >= 11) cur = 'دينارًا عراقيًا'; }
  return `${txt} ${cur}`;
}

export const fmtNum = (n) => (Math.round((n || 0) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });

export const debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

export const timeAgo = (ts) => {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return 'الآن';
  if (s < 3600) return `قبل ${Math.floor(s / 60)} د`;
  if (s < 86400) return `قبل ${Math.floor(s / 3600)} ساعة`;
  const d = Math.floor(s / 86400);
  if (d === 1) return 'أمس';
  if (d < 30) return `قبل ${d} يوم`;
  return new Date(ts).toLocaleDateString('en-GB');
};

export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

// رقم هاتف عراقي → صيغة دولية بلا + (9647XXXXXXXXX). يقبل 07xx وبـ 964 وبـ 00964 وبـ +964 والأرقام الهندية. يعيد '' إن لم يكن صالحًا.
export const iqPhone = (raw) => {
  let d = normDigits(String(raw || '')).replace(/[^0-9]/g, '');
  if (!d) return '';
  if (d.startsWith('00964')) d = d.slice(2);
  if (d.startsWith('964')) d = d.slice(3);
  else if (d.startsWith('0')) d = d.slice(1);
  if (d.startsWith('0')) d = d.slice(1);
  return /^7\d{9}$/.test(d) ? `964${d}` : (/^\d{8,10}$/.test(d) && !d.startsWith('7') ? `964${d}` : '');
};

// آخر ظهور: «اليوم 7:25 ص» / «أمس 7:25 م» / «12/10 7:25 ص» (نظام 12 ساعة)
export const seenText = (ts) => {
  if (!ts) return '';
  const d = new Date(ts); const h = d.getHours();
  const t = `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86400000);
  if (diff <= 0) return `اليوم ${t}`;
  if (diff === 1) return `أمس ${t}`;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${t}`;
};
