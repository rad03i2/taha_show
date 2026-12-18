// رسم الوصولات صورةً (384 نقطة = عرض الطباعة في ورق 58 ملم) بخط Cairo، لتُحوَّل إلى أوامر ESC/POS وتُطبع على الطابعة الحرارية.
import * as S from './store.js';
import { fmtNum, ymNow, ymParse, ymRange, CUR } from './util.js';

export const W = 384;
const M = 12;
const FONT = (w, s) => `${w} ${s}px Cairo, "Noto Sans Arabic", sans-serif`;
const p2 = (n) => String(n).padStart(2, '0');
const dateStr = (ts) => { const d = new Date(ts); return `${d.getFullYear()}/${p2(d.getMonth() + 1)}/${p2(d.getDate())}`; };
// الوقت بنظام 12 ساعة: 6:23:05 م
const timeStr = (ts) => { const d = new Date(ts); const h = d.getHours(); return `${h % 12 || 12}:${p2(d.getMinutes())}:${p2(d.getSeconds())} ${h < 12 ? 'ص' : 'م'}`; };
const money = (n) => `${fmtNum(n)} ${CUR}`;
const BOLT = 'M13.2 2.5 5.2 13.6h5.6l-1 7.9 8-11.1h-5.6z';

export async function loadFonts() {
  try { await Promise.all([document.fonts.load(FONT(500, 22), 'مرحبا 0123'), document.fonts.load(FONT(700, 22), 'مرحبا 0123'), document.fonts.load(FONT(800, 22), 'مرحبا 0123')]); } catch (e) { /* نكمل بالخط البديل */ }
}

class Doc {
  constructor(color = false) {
    this.color = color;
    this.H = 4200;
    this.c = document.createElement('canvas'); this.c.width = W; this.c.height = this.H;
    this.x = this.c.getContext('2d', { willReadFrequently: true });
    this.x.fillStyle = '#fff'; this.x.fillRect(0, 0, W, this.H);
    this.x.fillStyle = '#000'; this.x.strokeStyle = '#000';
    this.x.direction = 'rtl'; this.x.textBaseline = 'alphabetic';
    this.y = 6;
  }
  gap(n = 8) { this.y += n; return this; }
  font(w, s) { this.x.font = FONT(w, s); }
  width(str, w, s) { this.font(w, s); return this.x.measureText(str).width; }
  wrap(str, w, s, max) {
    this.font(w, s);
    const words = String(str).split(/\s+/).filter(Boolean); const lines = []; let cur = '';
    for (const wd of words) {
      const t = cur ? `${cur} ${wd}` : wd;
      if (cur && this.x.measureText(t).width > max) { lines.push(cur); cur = wd; } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }
  // نص (يلتف تلقائيًا). align: right | left | center
  text(str, { size = 22, weight = 600, align = 'right', lh = 1.5, max = W - 2 * M, color = '#000' } = {}) {
    const x = this.x; x.fillStyle = color;
    for (const ln of this.wrap(str, weight, size, max)) {
      this.font(weight, size);
      x.textAlign = align;
      x.fillText(ln, align === 'right' ? W - M : align === 'left' ? M : W / 2, this.y + size * 1.02);
      this.y += size * lh;
    }
    x.fillStyle = '#000';
    return this;
  }
  // سطر: تسمية يمينًا وقيمة يسارًا (تنزل القيمة لسطر ثانٍ إن ضاق المكان)
  row(label, value, { size = 21, lw = 600, vw = 800, vsize } = {}) {
    const x = this.x; const vs = vsize || size;
    const wl = this.width(label, lw, size); const wv = this.width(value, vw, vs);
    if (wl + wv + 14 > W - 2 * M) {
      this.text(label, { size, weight: lw, lh: 1.35 });
      this.text(value, { size: vs, weight: vw, lh: 1.45 });
      return this;
    }
    this.font(lw, size); x.textAlign = 'right'; x.fillText(label, W - M, this.y + size * 1.02);
    this.font(vw, vs); x.textAlign = 'left'; x.fillText(value, M, this.y + size * 1.02);
    this.y += Math.max(size, vs) * 1.42;
    return this;
  }
  dash(g = 7) { const x = this.x; this.y += g; x.save(); x.lineWidth = 2; x.setLineDash([6, 5]); x.beginPath(); x.moveTo(M, this.y); x.lineTo(W - M, this.y); x.stroke(); x.restore(); this.y += g + 2; return this; }
  solid(w = 3, g = 6) { const x = this.x; this.y += g; x.fillRect(M, this.y, W - 2 * M, w); this.y += w + g; return this; }
  // شريط أسود بنص أبيض
  band(str, size = 25) {
    const x = this.x; const h = Math.round(size * 1.7);
    this.y += 4; x.fillRect(0, this.y, W, h);
    x.fillStyle = '#fff'; this.font(800, size); x.textAlign = 'center'; x.fillText(str, W / 2, this.y + h / 2 + size * 0.36);
    x.fillStyle = '#000'; this.y += h + 8; return this;
  }
  // عنوان فرعي بخط عريض مع خط سفلي
  head(str, size = 22) { this.text(str, { size, weight: 800, lh: 1.25 }); const x = this.x; x.fillRect(M, this.y + 1, W - 2 * M, 2); this.y += 8; return this; }
  // علامة التطبيق فقط: الصاعقة بالأسود (بلا مربع)
  logo(title) {
    const x = this.x; const sc = 2.7; const top = this.y + 2;
    x.save(); x.translate(W / 2 - 11.7 * sc, top - 2.5 * sc); x.scale(sc, sc); x.fillStyle = '#000'; x.fill(new Path2D(BOLT)); x.restore();
    this.y = top + 19 * sc + 8;
    if (title) this.text(title, { size: 31, weight: 800, align: 'center', lh: 1.3 });
    return this;
  }
  // مربع المبلغ الكبير
  amount(label, value, { size = 42 } = {}) {
    const x = this.x; const h = size + 52; const top = this.y + 6;
    x.save(); x.lineWidth = 4; x.beginPath(); x.roundRect(M + 2, top, W - 2 * M - 4, h, 16); x.stroke(); x.restore();
    this.font(700, 20); x.textAlign = 'center'; x.fillText(label, W / 2, top + 28);
    const num = fmtNum(value);
    this.font(800, size); const wn = x.measureText(num).width; this.font(700, 22); const wc = x.measureText(CUR).width;
    const start = (W - (wn + wc + 8)) / 2;
    x.direction = 'ltr'; x.textAlign = 'left';
    this.font(800, size); x.fillText(num, start + wc + 8, top + h - 14);
    this.font(700, 22); x.fillText(CUR, start, top + h - 16);
    x.direction = 'rtl'; this.y = top + h + 8; return this;
  }
  // خلية شهر (أشكال تُفهم بالأبيض والأسود على الورق الحراري، وبالألوان في المعاينة/الصورة):
  // paid مربع ممتلئ · part نصفه السفلي ممتلئ · unpaid خط قطري من الزاوية العليا اليمنى إلى السفلى اليسرى · out حدّه منقّط (خارج المدة)
  cell(x, cx, cy, w, h, kind, num, fs = 22) {
    const PAL = { paid: '#138A4B', part: '#2563EB', unpaid: '#D12B2B', out: '#8A98AE' };
    const col = this.color ? PAL[kind] : '#000';
    const r = Math.min(9, h * 0.22); const lw = h < 30 ? 2.5 : 3;
    const edge = (i) => { x.beginPath(); x.roundRect(cx + i, cy + i, w - 2 * i, h - 2 * i, Math.max(2, r - i)); };
    x.save(); x.strokeStyle = col; x.fillStyle = col; x.lineCap = 'round';
    let numCol = this.color ? '#0D1A2D' : '#000'; let ny = cy + h / 2 + fs * 0.36;
    if (kind === 'paid') { edge(0); x.fill(); numCol = '#fff'; }
    else if (kind === 'part') {
      x.lineWidth = lw; edge(lw / 2); x.stroke();
      x.save(); edge(lw / 2); x.clip(); x.fillRect(cx, cy + h / 2, w, h / 2); x.restore();
      ny = cy + h / 2 - 4; // الرقم في النصف الأعلى الفارغ
    } else if (kind === 'unpaid') {
      x.lineWidth = lw; edge(lw / 2); x.stroke();
      x.lineWidth = lw - 0.5; x.beginPath(); x.moveTo(cx + w - lw - 2, cy + lw + 2); x.lineTo(cx + lw + 2, cy + h - lw - 2); x.stroke();
    } else {
      x.lineWidth = h < 30 ? 2.5 : 2.5; x.setLineDash([0.1, h < 30 ? 4 : 5]); edge(lw / 2); x.stroke(); x.setLineDash([]);
    }
    if (num !== '' && num != null) {
      this.font(800, fs); x.textAlign = 'center'; x.direction = 'ltr';
      if (kind === 'unpaid') { x.strokeStyle = '#fff'; x.lineWidth = 7; x.lineJoin = 'round'; x.strokeText(String(num), cx + w / 2, ny); } // هالة بيضاء تفصل الرقم عن الخط القطري
      x.fillStyle = numCol; x.fillText(String(num), cx + w / 2, ny);
    }
    x.restore();
  }
  // شبكة أشهر السنة: 6 × 2 ومفتاح الرموز تحتها
  year(sub, year) {
    const x = this.x; const cw = 56; const gap = 4; const ch = 46; const top0 = this.y + 4;
    const start = (W - (6 * cw + 5 * gap)) / 2;
    const KIND = { green: 'paid', partial: 'part', red: 'unpaid', yellow: 'unpaid', nopr: 'unpaid' };
    for (let i = 0; i < 12; i++) {
      const kind = KIND[S.monthTone(sub, `${year}-${p2(i + 1)}`)] || 'out'; // قبل بداية الحساب أو بعد الشهر الحالي أو بلا أمبيرية = خارج المدة
      const col = i % 6; const row = Math.floor(i / 6);
      this.cell(x, W - start - col * (cw + gap) - cw, top0 + row * (ch + gap), cw, ch, kind, i + 1);
    }
    this.y = top0 + 2 * ch + gap + 10;
    const items = [['paid', 'مسدد'], ['part', 'ناقص'], ['out', 'خارج المدة'], ['unpaid', 'غير مسدد']];
    items.forEach(([kind, t], idx) => {
      const col = idx % 2; const row = Math.floor(idx / 2);
      const bx = col === 0 ? W - M - 26 : W / 2 - 4 - 26; const by = this.y + row * 32;
      this.cell(x, bx, by, 26, 24, kind, '', 1);
      x.direction = 'rtl'; x.textAlign = 'right'; this.font(600, 18); x.fillStyle = '#000'; x.fillText(t, bx - 7, by + 19);
    });
    this.y += 66; return this;
  }
  sig(label, w = 165) {
    const x = this.x; this.y += 30;
    x.fillRect(W - M - w, this.y, w, 2);
    this.font(600, 17); x.textAlign = 'right'; x.fillText(label, W - M, this.y + 22);
    this.y += 26; return this;
  }
  sig2(a, b) {
    const x = this.x; this.y += 34; const w = 150;
    x.fillRect(W - M - w, this.y, w, 2); x.fillRect(M, this.y, w, 2);
    this.font(600, 17); x.textAlign = 'center';
    x.fillText(a, W - M - w / 2, this.y + 22); x.fillText(b, M + w / 2, this.y + 22);
    this.y += 28; return this;
  }
  zig() {
    const x = this.x; this.y += 4; const n = 24; const w = W / n;
    x.beginPath(); for (let i = 0; i < n; i++) { x.moveTo(i * w, this.y); x.lineTo(i * w + w / 2, this.y + 9); x.lineTo((i + 1) * w, this.y); }
    x.fill(); this.y += 16; return this;
  }
  done() {
    const h = Math.ceil(this.y + 10);
    const out = document.createElement('canvas'); out.width = W; out.height = h;
    const o = out.getContext('2d', { willReadFrequently: true }); o.fillStyle = '#fff'; o.fillRect(0, 0, W, h); o.drawImage(this.c, 0, 0, W, h, 0, 0, W, h);
    return out;
  }
}

/* ───── أجزاء مشتركة ───── */
const who = () => S.actor();
const shortId = (id) => String(id || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || '——';
// الموقع في الوصل رموز فقط: «م ق . ف1 . كا شهاب» = مولدة قديمة · فيز 1 · كابينة شهاب (م + أول حرف من قديمة/جديدة، ف + رقم الفيز، كا = كابينة + اسمها الحقيقي)
const genLabel = (gen) => {
  const n = String((gen && gen.name) || '').trim();
  const showNumber = ['مولد رقم واحد', 'مولد رقم اثنين', 'مولد رقم ثلاثة'].indexOf(n);
  if (showNumber >= 0) return 'بورد ' + (showNumber + 1);
  if (/قديم/.test(n)) return 'بورد ق';
  if (/جديد/.test(n)) return 'بورد ج';
  const t = n.replace(/^ال/, '').replace(/^مولدة\s*/, '').replace(/^ال/, '').trim();
  return t ? `بورد ${[...t][0]}` : 'بورد';
};
const phaseShort = (ph) => { const n = String((ph && ph.name) || '').trim(); const m = n.match(/\d+/); return m ? `ف${m[0]}` : n ? `ف ${n.replace(/^فيز\s*/, '')}` : ''; };
const cabShort = (cab) => { if (!cab || cab.loose) return ''; const n = String(cab.name || '').replace(/^كابينة\s*/, '').trim(); return n ? `كا ${n}` : ''; };
const locShort = (sub) => { const { gen, phase, cab } = S.pathOf(sub); return [genLabel(gen), phaseShort(phase), cabShort(cab)].filter(Boolean).join(' . '); };
const monthNum = (ym) => { const { y, m } = ymParse(ym); return `${y} / شهر ${m}`; };
const dmyStr = (iso) => { const [y, m, d] = String(iso).split('-').map(Number); return `${d}/${m}/${y}`; };
const periodOf = (ym) => { const p = S.periodOf(ym); return `من ${dmyStr(p.from)} إلى ${dmyStr(p.to)}`; }; // فترة التسعيرة المحددة أو الشهر كاملًا
const dmy = (ts) => { const d = new Date(ts); return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`; };
const hm = (ts) => { const d = new Date(ts); const h = d.getHours(); return `${h % 12 || 12}:${p2(d.getMinutes())} ${h < 12 ? 'ص' : 'م'}`; };

function header(d, title) { d.zig().logo('حسابات المولدة').gap(2).band(title); }
function subBlock(d, sub, ym, { noPrice = false } = {}) {
  const { gen } = S.pathOf(sub);
  d.text(sub.name, { size: 28, weight: 800, lh: 1.3 });
  d.gap(2);
  d.row('الموقع', locShort(sub), { size: 21, vsize: 22 });
  d.row('الأمبيرات', sub.ampMode ? S.ampLabel(sub) : fmtNum(S.ampsFor(sub, ym)), { size: 21, vsize: sub.ampMode ? 21 : 24 });
  if (!noPrice) { const pr = S.priceFor(ym || ymNow(), gen && gen.id); d.row('سعر الأمبير', pr > 0 ? money(pr) : 'غير محدد', { size: 20, vw: 800 }); }
  if (sub.phone) d.row('الهاتف', sub.phone, { size: 20 });
  return gen;
}
function footer(d, note) {
  d.dash().text('شكرًا لتعاملكم معنا', { size: 23, weight: 800, align: 'center', lh: 1.4 });
  if (note) d.text(note, { size: 17, weight: 500, align: 'center', lh: 1.4 });
  d.gap(2).text('حسابات المولدة - برمجة رضوان عبدالهادي', { size: 16, weight: 700, align: 'center', lh: 1.45 });
  d.zig().gap(4);
}
// ما سُدِّد من شهر حتى لحظة وصل معيّن (يشمل الإلغاءات)
function paidUpTo(subId, ym, at) {
  let t = 0;
  for (const r of S.receiptsOf(subId)) { if (r.at > at) continue; for (const it of r.items || []) if (it.ym === ym) t += it.amount; }
  return t;
}

// وصل واحد لعدة أشهر: عدد الأشهر لكل سنة، وسعر الأمبير وعدد الأمبيرات لكل شهر، والمبلغ الكلي
function multiMonths(d, sub, rc, items) {
  const x = d.x; const gen = S.pathOf(sub).gen;
  const byYear = {}; items.forEach((it) => { const y = ymParse(it.ym).y; byYear[y] = (byYear[y] || 0) + 1; });
  d.dash().head(`الأشهر المسدَّدة (${items.length})`);
  for (const [y, n] of Object.entries(byYear)) d.row(`سنة ${y}`, `${n} ${n > 10 ? 'شهرًا' : n > 2 ? 'أشهر' : n === 2 ? 'شهران' : 'شهر'}`, { size: 20, vw: 800 });
  d.dash();
  d.font(700, 16); x.textAlign = 'right'; x.fillText('الشهر', W - M, d.y + 16); x.fillText('أمب', 205, d.y + 16); x.fillText('السعر', 150, d.y + 16); x.textAlign = 'left'; x.fillText('المستقطع', M, d.y + 16); d.y += 24;
  let remSum = 0;
  for (const it of items) {
    const r = S.recAny(sub.id, it.ym); const due = r ? r.due || 0 : S.dueOf(sub, it.ym);
    const pr = S.priceFor(it.ym, gen && gen.id) || (S.ampsFor(sub, it.ym) ? Math.round(due / S.ampsFor(sub, it.ym)) : 0);
    const rem = Math.max(0, due - paidUpTo(sub.id, it.ym, rc.at));
    d.font(800, 19); x.textAlign = 'right'; x.fillText(monthNum(it.ym), W - M, d.y + 20);
    x.direction = 'ltr'; d.font(700, 19); x.textAlign = 'right'; x.fillText(fmtNum(S.ampsFor(sub, it.ym)), 205, d.y + 20); x.fillText(fmtNum(pr), 150, d.y + 20);
    d.font(800, 20); x.textAlign = 'left'; x.fillText(fmtNum(Math.abs(it.amount)), M, d.y + 20); x.direction = 'rtl';
    d.y += 28;
    if (rem > 0) { remSum += rem; d.text(`ناقص — المتبقي ${money(rem)}`, { size: 16, weight: 700, lh: 1.3 }); }
    x.save(); x.lineWidth = 1; x.setLineDash([2, 4]); x.beginPath(); x.moveTo(M, d.y); x.lineTo(W - M, d.y); x.stroke(); x.restore(); d.y += 4;
  }
  d.solid(2, 4);
  if (rc.credit) d.row('خُصم من «له علينا»', money(rc.credit), { size: 20, vw: 800 });
  if (rc.disc) d.row('خصم (مسامحة)', money(rc.disc), { size: 20, vw: 800 });
  d.amount('المبلغ الكلي المستلم', Math.abs(rc.amount));
  if (remSum > 0) d.row('المتبقي على هذه الأشهر', money(remSum), { size: 20, vw: 800 });
}

/* ───── وصل استلام (للأشهر المسدَّدة في هذا الوصل فقط) ───── */
export function payReceiptDoc(rc, { color = false } = {}) {
  const sub = S.ix().sub.get(rc.subId); if (!sub) return null;
  const cancel = rc.kind === 'cancel';
  const items = rc.items && rc.items.length ? rc.items : [];
  const firstYm = items.length ? items[0].ym : ymNow();
  const d = new Doc(color);
  header(d, cancel ? 'وصل إلغاء تسديد' : 'وصل استلام');
  d.row('رقم الوصل', shortId(rc.id), { size: 21, vsize: 24 });
  d.row('التاريخ', `${dateStr(rc.at)}  ${timeStr(rc.at)}`, { size: 20, vw: 700 });
  d.row('المستلم', S.byName(rc) || 'غير معروف', { size: 21, vsize: 23 });
  d.dash();
  const multi = items.length > 1 && !cancel;
  subBlock(d, sub, firstYm, { noPrice: multi });
  if (multi) multiMonths(d, sub, rc, items);
  else for (const it of items) {
    const r = S.recAny(sub.id, it.ym); const due = r ? r.due || 0 : S.dueOf(sub, it.ym);
    const rem = Math.max(0, due - paidUpTo(sub.id, it.ym, rc.at));
    d.dash();
    d.text('مدة الاشتراك', { size: 19, weight: 600, lh: 1.3 });
    d.text(periodOf(it.ym), { size: 21, weight: 800, lh: 1.4 });
    d.row('مبلغ الشهر المستحق', money(due), { size: 20, vw: 800 });
    d.row(cancel ? 'المبلغ الملغى' : 'المبلغ المستقطع', money(Math.abs(it.amount)), { size: 20, vw: 800 });
    d.row('المتبقي', money(rem), { size: 20, vw: 800 });
  }
  if (!multi) { d.solid(2, 4); if (rc.credit) d.row(cancel ? 'أُعيد إلى «له علينا»' : 'خُصم من «له علينا»', money(rc.credit), { size: 20, vw: 800 }); if (rc.disc) d.row(cancel ? 'أُلغي الخصم' : 'خصم (مسامحة)', money(rc.disc), { size: 20, vw: 800 }); d.amount(cancel ? 'المبلغ الملغى' : 'المبلغ المستلم', Math.abs(rc.amount)); }
  footer(d, 'يُحتفظ بهذا الوصل لإثبات الدفع');
  return d.done();
}

/* ───── كشف حساب المشترك ───── */
export function statementDoc(sub, { color = false } = {}) {
  const d = new Doc(color); const now = Date.now(); const cur = ymNow();
  header(d, 'كشف حساب');
  d.row('التاريخ', `${dateStr(now)}  ${timeStr(now)}`, { size: 20, vw: 700 });
  d.row('أعدّه', who() || '—', { size: 21, vsize: 23 });
  d.dash();
  subBlock(d, sub, cur);
  const start = sub.startYM || cur; const { y: sy, m: sm } = ymParse(start);
  d.row('بداية الاشتراك', `${sub.startDay || 1}/${sm}/${sy}`, { size: 20, vw: 700 });
  d.row('الاشتراك الشهري', money(S.dueOf(sub)), { size: 20, vw: 800 });
  const t = S.debtOf(sub);
  d.gap(2);
  if (t.total > 0) d.amount('إجمالي المتبقي', t.total); else { d.gap(4); d.text('✓ الحساب مسدد بالكامل', { size: 26, weight: 800, align: 'center', lh: 1.5 }); }
  // كل الأشهر من البداية حتى الشهر الحالي (وما سُدِّد مقدّمًا)
  const last = (() => { let m = cur; for (const k of Object.keys(S.raw().records)) { const r = S.raw().records[k]; if (!r.deleted && r.subId === sub.id && r.ym > m) m = r.ym; } return m; })();
  const months = ymRange(start, last).slice(-60);
  d.dash().head(`كشف الأشهر (${months.length})`);
  const x = d.x;
  for (const ym of months) {
    const r = S.rec(sub.id, ym); const due = S.monthDue(sub, ym); const paid = r ? r.paid || 0 : 0; const rem = Math.max(0, due - paid);
    d.font(800, 20); x.textAlign = 'right'; x.fillText(monthNum(ym), W - M, d.y + 20);
    x.direction = 'ltr'; d.font(700, 19); x.textAlign = 'left'; x.fillText(`${fmtNum(paid)}`, M, d.y + 20); x.direction = 'rtl';
    d.font(600, 17); x.textAlign = 'left'; x.fillText('الواصل', M + d.width(fmtNum(paid), 700, 19) + 10, d.y + 19);
    d.y += 27;
    d.font(700, 18); x.textAlign = 'right'; x.fillText(`المتبقي ${fmtNum(rem)}`, W - M, d.y + 18);
    d.font(500, 15); x.textAlign = 'left';
    x.fillText(r ? `${dmy(r.at)} ${hm(r.at)} · ${r.by || '—'}` : 'لم يُسدَّد', M, d.y + 17);
    d.y += 25; x.save(); x.lineWidth = 1; x.setLineDash([2, 4]); x.beginPath(); x.moveTo(M, d.y); x.lineTo(W - M, d.y); x.stroke(); x.restore(); d.y += 4;
  }
  const debts = (S.ix().debtsBySub.get(sub.id) || []).slice().sort((a, b) => b.at - a.at);
  if (debts.length) {
    d.dash().head('الديون المسجّلة');
    for (const e of debts.slice(0, 8)) {
      d.font(700, 19); x.textAlign = 'right'; x.fillText(`${e.kind === 'debt' ? 'دين' : 'تسديد'}  ${dateStr(e.at)}`, W - M, d.y + 20);
      x.direction = 'ltr'; d.font(800, 20); x.textAlign = 'left'; x.fillText((e.kind === 'debt' ? '+' : '−') + fmtNum(e.amount), M, d.y + 20); x.direction = 'rtl'; d.y += 28;
      if (e.note) d.text(e.note, { size: 16, weight: 500, lh: 1.3 });
    }
    d.solid(2, 3);
    d.row('رصيد الدين المسجّل', money(t.manual), { size: 20, vw: 800 });
  }
  const y = ymParse(cur).y;
  d.dash().head(`أشهر سنة ${y}`).year(sub, y);
  footer(d, 'كشف الحساب حتى لحظة الطباعة');
  return d.done();
}

/* ───── وصل دين / تسديد دين ───── */
export function debtDoc(e, { color = false } = {}) {
  const sub = S.ix().sub.get(e.subId); if (!sub) return null;
  const isDebt = e.kind === 'debt' || e.kind === 'refund';
  const TT = { debt: 'وصل دين', payment: 'وصل تسديد دين', credit: 'وصل طلب مشترك', refund: 'وصل تسديد للمشترك' };
  const d = new Doc(color);
  header(d, TT[e.kind] || 'وصل دين');
  d.row('رقم الوصل', shortId(e.id), { size: 21, vsize: 24 });
  d.row('التاريخ', `${dateStr(e.at)}  ${timeStr(e.at)}`, { size: 20, vw: 700 });
  d.row(isDebt ? 'سُجّل بواسطة' : 'المستلم', e.by || '—', { size: 21, vsize: 23 });
  d.dash();
  subBlock(d, sub);
  d.dash();
  d.amount({ debt: 'مبلغ الدين', payment: 'المبلغ المسدَّد من الدين', credit: 'مبلغ طلب المشترك (له علينا)', refund: 'المبلغ المسدَّد للمشترك' }[e.kind] || 'المبلغ', e.amount);
  if (e.note) { d.head('السبب / الملاحظة', 20); d.text(e.note, { size: 21, weight: 600, lh: 1.5 }); }
  d.dash().head('الرصيد');
  { const b = S.manualBalance(sub.id); d.row(b >= 0 ? 'رصيد الدين المسجّل الآن' : 'له علينا الآن', money(Math.abs(b)), { size: 20, vw: 800 }); }
  if (e.kind === 'debt') d.sig('توقيع المشترك (إقرار)');
  footer(d, e.kind === 'debt' ? 'أقرّ المشترك بالمبلغ أعلاه' : '');
  return d.done();
}

/* ───── وصل تجريبي ───── */
export function testDoc() {
  const d = new Doc(); const now = Date.now();
  header(d, 'طباعة تجريبية');
  d.text('إن ظهر هذا الوصل واضحًا فالطابعة جاهزة.', { size: 21, weight: 700, align: 'center', lh: 1.5 });
  d.dash();
  d.row('التاريخ', `${dateStr(now)}  ${timeStr(now)}`, { size: 20, vw: 700 });
  d.row('المبلغ', money(28000), { size: 21, vsize: 24 });
  d.amount('المبلغ المستلم', 1250000);
  d.text('أبجد هوز حطي كلمن سعفص قرشت ثخذ ضظغ 0123456789', { size: 20, weight: 600, align: 'center', lh: 1.5 });
  footer(d, 'حسابات المولدة');
  return d.done();
}

/* ───── بطاقة بيانات دخول المدير (للتسليم) ───── */
export function credDoc({ name, username, password }) {
  const d = new Doc(); const now = Date.now();
  header(d, 'بيانات دخول المدير');
  d.text('حسابات المولدة', { size: 24, weight: 800, align: 'center', lh: 1.4 });
  d.text('احتفظ بهذه الورقة في مكان آمن ولا تشاركها مع أحد.', { size: 18, weight: 600, align: 'center', lh: 1.5 });
  d.dash();
  d.row('الاسم', name || '—', { size: 22, vw: 800 });
  d.dash();
  d.text('اسم المستخدم', { size: 19, weight: 600, align: 'center', lh: 1.3 });
  d.x.direction = 'ltr'; d.text(username || '', { size: 32, weight: 800, align: 'center', lh: 1.4 }); d.x.direction = 'rtl';
  d.gap(4);
  d.text('كلمة المرور', { size: 19, weight: 600, align: 'center', lh: 1.3 });
  d.x.direction = 'ltr'; d.text(password || '', { size: 36, weight: 800, align: 'center', lh: 1.4 }); d.x.direction = 'rtl';
  d.dash();
  d.text('١) ثبّت التطبيق وافتحه.', { size: 18, weight: 600, lh: 1.5 });
  d.text('٢) أدخل اسم المستخدم وكلمة المرور أعلاه.', { size: 18, weight: 600, lh: 1.5 });
  d.text('٣) من «المزيد ← إدارة المشرفين» أنشئ حسابات المشرفين.', { size: 18, weight: 600, lh: 1.5 });
  d.text('٤) غيّر كلمة المرور بعد أول دخول إن رغبت.', { size: 18, weight: 600, lh: 1.5 });
  d.text(`صدرت في ${dateStr(now)}  ${timeStr(now)}`, { size: 16, weight: 500, align: 'center', lh: 1.4 });
  d.gap(2).text('حسابات المولدة - برمجة رضوان', { size: 16, weight: 700, align: 'center', lh: 1.45 });
  d.zig().gap(4);
  return d.done();
}

/* ───── ESC/POS ───── */
// يحوّل اللوحة (عرضها 384) إلى أوامر طباعة نقطية على دفعات من 64 سطرًا (متوافقة مع الطابعات الصغيرة)
export function toEscPos(canvas) {
  const w = canvas.width; const h = canvas.height; const bpr = w / 8;
  const px = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const out = [0x1b, 0x40, 0x1b, 0x61, 0x01]; // تهيئة + توسيط
  for (let y0 = 0; y0 < h; y0 += 64) {
    const rows = Math.min(64, h - y0);
    out.push(0x1d, 0x76, 0x30, 0x00, bpr & 255, bpr >> 8, rows & 255, rows >> 8);
    for (let y = y0; y < y0 + rows; y++) {
      for (let xb = 0; xb < bpr; xb++) {
        let b = 0;
        for (let bit = 0; bit < 8; bit++) {
          const i = (y * w + xb * 8 + bit) * 4;
          const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
          if (px[i + 3] > 40 && lum < 150) b |= 0x80 >> bit;
        }
        out.push(b);
      }
    }
  }
  out.push(0x1b, 0x4a, 0x80, 0x1b, 0x4a, 0x50); // تغذية الورق لقطعه
  return Uint8Array.from(out);
}
export function toBase64(bytes) {
  let s = ''; const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}
