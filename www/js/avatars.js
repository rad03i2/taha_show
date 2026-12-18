// أيقونات الأشخاص (5 أشكال بألوان مختلفة) بدل الصور الحقيقية. بلا اعتماديات: SVG مضمّن.
// القاعدة: لكل حساب أيقونة ثابتة. المدير = الأيقونة 4 (النظارة والكرافتة)، والمشرف يُسنَد له عند إنشاء حسابه أقل الأيقونات 0–3 استعمالًا،
// ومن لا أيقونة محفوظة له (حسابات قديمة) يُشتق له رقم ثابت من معرّفه فتبقى كما هي على كل الأجهزة.
const BODY = '<path d="M9 64c1.2-13.5 10.2-21 23-21s21.8 7.5 23 21z" fill="#fff"/>';
const HEAD = '<circle cx="32" cy="25" r="10.5" fill="#fff"/>';
const wrap = (bg, inner) => `<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="${bg}"/>${inner}</svg>`;

export const AV_ICONS = [
  // 0 — شخص بسيط
  wrap('#2563EB', `${BODY}${HEAD}`),
  // 1 — شعر قصير
  wrap('#0F9D8A', `${BODY}${HEAD}<path d="M21.2 24.5c-.6-8 4.4-14.2 10.8-14.2s11.4 6.2 10.8 14.2c-1.6-4.2-4.6-6.6-10.8-6.6s-9.2 2.4-10.8 6.6z" fill="#0B5E54"/>`),
  // 2 — شعر طويل
  wrap('#8B5CF6', `<path d="M18.5 27c0-10 5.2-16.5 13.5-16.5S45.5 17 45.5 27v13.5c0 3-2.6 5-5.6 5H24.1c-3 0-5.6-2-5.6-5z" fill="#5B2FBF"/>${BODY}${HEAD}<path d="M21.6 24c2.2-4.6 5.6-6.4 10.4-6.4s8.2 1.8 10.4 6.4c-2.4-1.6-5.4-2.4-10.4-2.4s-8 .8-10.4 2.4z" fill="#5B2FBF"/>`),
  // 3 — خوذة عامل
  wrap('#E07B00', `${BODY}${HEAD}<path d="M20.6 23c0-7.6 5-12.2 11.4-12.2s11.4 4.6 11.4 12.2z" fill="#FFD84D"/><rect x="16.5" y="22" width="31" height="4" rx="2" fill="#FFD84D"/><rect x="30" y="10.8" width="4" height="9" fill="#F5B800"/>`),
  // 4 — المدير: نظارة وكرافتة
  wrap('#1E3A8A', `${BODY}${HEAD}<g fill="none" stroke="#1E3A8A" stroke-width="2"><circle cx="27.4" cy="25" r="3.4"/><circle cx="36.6" cy="25" r="3.4"/><path d="M30.8 25h2.4"/></g><path d="M32 44.5l-3.2 3.6 3.2 12.4 3.2-12.4z" fill="#1E3A8A"/><path d="M26.4 43.4 32 47l5.6-3.6" fill="none" stroke="#1E3A8A" stroke-width="2" stroke-linejoin="round"/>`),
];
export const AV_COUNT = AV_ICONS.length;
const MGR = AV_COUNT - 1;      // أيقونة المدير
const POOL = AV_COUNT - 1;     // المشرفون: 0 … 3

const hash = (s) => { let h = 7; for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
// رقم الأيقونة لحساب (p = { id, role, icon? })
export const iconIndex = (p) => {
  if (p && Number.isInteger(p.icon) && p.icon >= 0) return p.icon % AV_COUNT;
  if (p && p.role === 'manager') return MGR;
  return hash(p && (p.id || p.name)) % POOL;
};
// الأقل استعمالًا بين أيقونات المشرفين (0 … 3) لحساب جديد
export const leastUsedIcon = (accounts) => {
  const n = Array(POOL).fill(0);
  for (const a of accounts) { const i = iconIndex(a); if (i < POOL) n[i]++; }
  return n.indexOf(Math.min(...n));
};
export const personAvatar = (p, big = false) => `<span class="av pic ${big ? 'big' : ''}">${AV_ICONS[iconIndex(p)]}</span>`;
