// جدول المشتركين: لوحة (canvas) تُرسم فيها الصفوف الظاهرة فقط، فتبقى سلسة مع آلاف المشتركين.
// تكبير وتصغير بالقرص، سحب بالإصبع مع عطالة، نقرتان للتكبير. الرأس وأعمدة (ت، الاسم، الأمبيرات) مثبّتة.
import * as S from './store.js';
import { ymNow, ymParse, fmtNum, normDigits } from './util.js';

const HDR = 46; const ROW = 42; const GRP = 32;
const C_NO = 34; const C_NAME = 146; const C_AMP = 42; const FW = C_NO + C_NAME + C_AMP;
const CW = 42; const MW = 12 * CW;
const FONT = (w, px) => `${w} ${Math.max(6, px)}px Cairo, "Noto Sans Arabic", sans-serif`;

// حالة العرض تبقى بين إعادات الرسم (التحديث الفوري عند أي تغيير)
export const T = { s: 0, panX: 0, panY: 0, busy: false };
let cur = null;
export const tableBusy = () => T.busy;
// المجموعات المطويّة (بورد/فيز/كابينة) بالمعرّف: اختيارية، والافتراضي مفتوح، وتبقى طوال الجلسة فقط
const COLL = new Set();


// q: نص البحث (اسم المشترك أو رقم الجوزة)؛ الفارغ = الكل. المجموعات التي لا نتيجة فيها تختفي.
function buildRows(q = '') {
  const rows = [];
  const qs = normDigits(String(q || '').trim()); const isNo = /^\d+$/.test(qs); const searching = !!qs;
  const pass = (sub, cn) => !qs || sub.name.includes(String(q).trim()) || (isNo && String(cn.no) === qs);
  for (const g of S.generators()) {
    const gRows = []; let gN = 0;
    for (const p of S.phasesOf(g.id)) {
      const pRows = []; let pN = 0;
      for (const c of S.cabinetsOf(p.id)) {
        const conns = S.connsOf(c.id).filter((cn) => S.subsOfConn(cn.id).some((sub) => pass(sub, cn)));
        if (!conns.length) continue;
        const cRows = []; let cN = 0;
        for (const cn of conns) for (const sub of S.subsOfConn(cn.id)) if (pass(sub, cn)) { cRows.push({ t: 's', sub, no: cn.no }); cN++; }
        const cOpen = searching || !COLL.has(c.id);
        pRows.push({ t: 'g', lvl: 2, key: c.id, text: c.loose ? 'بدون كابينة' : c.name, n: cN, open: cOpen }); if (cOpen) pRows.push(...cRows);
        pN += cN;
      }
      if (!pN) continue;
      const pOpen = searching || !COLL.has(p.id);
      gRows.push({ t: 'g', lvl: 1, key: p.id, text: p.name, n: pN, open: pOpen }); if (pOpen) gRows.push(...pRows);
      gN += pN;
    }
    if (!gN) continue;
    const gOpen = searching || !COLL.has(g.id);
    rows.push({ t: 'g', lvl: 0, key: g.id, text: g.name, n: gN, open: gOpen }); if (gOpen) rows.push(...gRows);
  }
  const ys = new Array(rows.length + 1); let y = 0;
  rows.forEach((r, i) => { ys[i] = y; y += r.t === 'g' ? GRP : ROW; }); ys[rows.length] = y;
  return { rows, ys, total: y };
}

export function mountTable(wrap, { year, onTap, onHold, query }) {
  if (cur && cur.cleanup) cur.cleanup();
  const canvas = wrap.querySelector('canvas'); const ctx = canvas.getContext('2d');
  const cs = getComputedStyle(document.documentElement);
  const col = (n) => cs.getPropertyValue(n).trim() || '#888';
  const COL = { bg: col('--surface'), bg2: col('--surface2'), line: col('--line'), ink: col('--ink'), ink2: col('--ink2'), ink3: col('--ink3'), pri: col('--primary'), green: '#138A4B', red: '#D12B2B', yellow: '#F2B01E', blue: '#2563EB', xfer: '#2563EB', pzc: '#7C5CFA', nav: col('--nav2'), amber: col('--amber') };
  let W = 0; let H = 0; let data = buildRows(query ? query() : ''); let raf = 0; let dirty = true;

  // الهاتف: نحو 6 أشهر ظاهرة والباقي بالسحب. التابلت: السنة كاملة (12 شهرًا) بحجم أكبر
  const fitScale = () => (W >= 700 ? Math.min(1.7, Math.max(0.9, W / (FW + MW))) : Math.min(1.15, Math.max(0.55, W / (FW + 6.5 * CW))));
  const size = () => {
    const top = wrap.getBoundingClientRect().top; const tb = document.getElementById('tabbar');
    const bottomBar = tb && !tb.hidden && tb.offsetHeight < 200; // على التابلت الأفقي يصير الشريط عمودًا جانبيًا فلا يأخذ من الارتفاع
    const h = Math.max(260, window.innerHeight - top - (bottomBar ? tb.offsetHeight + 18 : 16));
    wrap.style.height = `${h}px`;
    const dpr = window.devicePixelRatio || 1; W = wrap.clientWidth; H = h;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!T.s) T.s = fitScale();
    clamp(); dirty = true;
  };
  const clamp = () => {
    T.s = Math.min(3, Math.max(0.35, T.s));
    const maxX = Math.max(0, MW * T.s - (W - FW * T.s)); const maxY = Math.max(0, data.total * T.s - (H - HDR * T.s));
    T.panX = Math.min(maxX, Math.max(0, T.panX)); T.panY = Math.min(maxY, Math.max(0, T.panY));
  };
  const zoomAt = (px, py, ns) => {
    const s = T.s; ns = Math.min(3, Math.max(0.35, ns));
    const um = (W - FW * s + T.panX - px) / s;          // موضع أفقي داخل منطقة الأشهر (وحدات عالمية)
    const wy = (py - HDR * s + T.panY) / s;              // موضع رأسي عالمي
    T.s = ns;
    T.panX = px - W + FW * ns + um * ns;
    T.panY = wy * ns - (py - HDR * ns);
    clamp(); dirty = true;
  };
  const rowAt = (wy) => { let lo = 0; let hi = data.rows.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (data.ys[m] <= wy) lo = m; else hi = m - 1; } return lo; };

  const checkPath = (cx, cy, k) => { ctx.beginPath(); ctx.moveTo(cx - 0.3 * k, cy + 0.02 * k); ctx.lineTo(cx - 0.08 * k, cy + 0.24 * k); ctx.lineTo(cx + 0.32 * k, cy - 0.2 * k); };

  function draw() {
    dirty = false;
    const s = T.s; const nowYM = ymNow();
    ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, W, H);
    ctx.direction = 'rtl'; ctx.textBaseline = 'middle';
    if (!data.rows.length) { ctx.fillStyle = COL.ink2; ctx.font = FONT(600, 16); ctx.textAlign = 'center'; ctx.fillText(query && String(query()).trim() ? 'لا نتائج للبحث' : 'لا يوجد مشتركون بعد', W / 2, H / 2); return; }
    const bodyTop = HDR * s; const mAvail = W - FW * s;
    const first = rowAt(Math.max(0, T.panY / s)); const lastWy = (T.panY + H - bodyTop) / s;
    for (let i = first; i < data.rows.length && data.ys[i] <= lastWy; i++) {
      const r = data.rows[i]; const y0 = bodyTop + data.ys[i] * s - T.panY; const rh = (r.t === 'g' ? GRP : ROW) * s;
      if (r.t === 'g') {
        const lv = r.lvl || 0; const ind = lv * 14 * s;
        ctx.fillStyle = COL.pri; ctx.globalAlpha = [0.24, 0.16, 0.09][lv]; ctx.fillRect(0, y0, W, rh); ctx.globalAlpha = 1;
        // سهم الطي: ▾ مفتوح، ◂ مطوي (الاتجاه يسارًا لأن الواجهة RTL)
        const ax = W - 14 * s - ind; const ay = y0 + rh / 2; const k = 5 * s;
        ctx.fillStyle = COL.ink2; ctx.beginPath();
        if (r.open) { ctx.moveTo(ax - k, ay - k * 0.5); ctx.lineTo(ax + k, ay - k * 0.5); ctx.lineTo(ax, ay + k * 0.7); } else { ctx.moveTo(ax + k * 0.5, ay - k); ctx.lineTo(ax + k * 0.5, ay + k); ctx.lineTo(ax - k * 0.7, ay); }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = COL.ink; ctx.font = FONT(lv === 0 ? 800 : 700, (lv === 0 ? 14 : 13) * s); ctx.textAlign = 'right'; ctx.fillText(r.text, W - 28 * s - ind, y0 + rh / 2);
        ctx.fillStyle = COL.ink3; ctx.font = FONT(700, 12 * s); ctx.textAlign = 'left'; ctx.direction = 'ltr'; ctx.fillText(String(r.n), 10 * s, y0 + rh / 2); ctx.direction = 'rtl';
        continue;
      }
      const sub = r.sub; const even = i % 2 === 0;
      ctx.fillStyle = even ? COL.bg : COL.bg2; ctx.fillRect(0, y0, W, rh);
      // خلايا الأشهر (تُقصّ تحت الأعمدة المثبّتة)
      ctx.save(); ctx.beginPath(); ctx.rect(0, y0, mAvail, rh); ctx.clip();
      for (let m = 0; m < 12; m++) {
        const xr = W - FW * s - m * CW * s + T.panX; const xl = xr - CW * s;
        if (xr < 0 || xl > mAvail) continue;
        const ym = `${year}-${String(m + 1).padStart(2, '0')}`; const k = S.monthTone(sub, ym);
        const pad = 1.5 * s; const bx = xl + pad; const by = y0 + pad; const bw = CW * s - 2 * pad; const bh = rh - 2 * pad;
        if (COL[k]) {
          // المربع كله يتلوّن: أخضر مسدد · أحمر مستحق شهر · أصفر أكثر من شهر · أزرق ناقص
          ctx.fillStyle = COL[k]; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 5 * s); ctx.fill();
        } else if (k === 'partial') {
          // ناقص: حدود خضراء ونصف المربع السفلي أخضر، والمتبقي بالألف في النصف الأخضر
          ctx.strokeStyle = COL.green; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 5 * s); ctx.stroke();
          ctx.save(); ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 5 * s); ctx.clip(); ctx.fillStyle = COL.green; ctx.fillRect(bx, by + bh / 2, bw, bh / 2); ctx.restore();
          if (s >= 0.9) { ctx.fillStyle = '#fff'; ctx.font = FONT(800, 11 * s); ctx.textAlign = 'center'; ctx.direction = 'ltr'; ctx.fillText(`${Math.round(S.remainOf(sub, ym) / 1000)}k`, bx + bw / 2, by + bh * 0.76); ctx.direction = 'rtl'; }
        } else if (k === 'nosub') { ctx.fillStyle = '#141414'; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 5 * s); ctx.fill();
        } else if (k === 'paused') { ctx.fillStyle = COL.pzc + '26'; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 5 * s); ctx.fill(); ctx.strokeStyle = COL.pzc; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 5 * s); ctx.stroke(); ctx.setLineDash([]);
        } else if (k === 'nopr') { ctx.strokeStyle = COL.ink3; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 5 * s); ctx.stroke(); ctx.setLineDash([]);
        } else if (k === 'future') { ctx.strokeStyle = COL.line; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 6 * s); ctx.stroke(); }
        else { ctx.strokeStyle = COL.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(bx + bw * 0.3, by + bh / 2); ctx.lineTo(bx + bw * 0.7, by + bh / 2); ctx.stroke(); }
        // علامة الإيقاف / غير مشترك: نصف المربع السفلي أسود
        if (k === 'paused' || (k !== 'nosub' && k !== 'partial' && k !== 'xfer' && k !== 'before' && S.hasPause(sub, ym))) { ctx.save(); ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 5 * s); ctx.clip(); ctx.fillStyle = 'rgba(0,0,0,.86)'; ctx.fillRect(bx, by + bh / 2, bw, bh / 2); ctx.restore(); }
      }
      ctx.restore();
      // الأعمدة المثبّتة (فوق الخلايا)
      ctx.fillStyle = even ? COL.bg : COL.bg2; ctx.fillRect(W - FW * s, y0, FW * s, rh);
      ctx.strokeStyle = COL.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(W - FW * s, y0); ctx.lineTo(W - FW * s, y0 + rh); ctx.stroke();
      ctx.fillStyle = COL.ink2; ctx.font = FONT(600, 13 * s); ctx.textAlign = 'center'; ctx.fillText(String(r.no ?? ''), W - C_NO * s / 2, y0 + rh / 2);
      ctx.fillStyle = COL.ink; ctx.font = FONT(700, 15 * s); ctx.textAlign = 'right';
      const maxW = (C_NAME - 10) * s; let nm = sub.name;
      if (ctx.measureText(nm).width > maxW) { while (nm.length > 2 && ctx.measureText(nm + '…').width > maxW) nm = nm.slice(0, -1); nm += '…'; }
      ctx.fillText(nm, W - C_NO * s - 6 * s, y0 + rh / 2);
      ctx.font = FONT(700, 15 * s); ctx.textAlign = 'center'; ctx.fillText(sub.ampMode === 'free' ? 'مج' : sub.ampMode === 'none' ? '—' : fmtNum(sub.amps), W - (C_NO + C_NAME + C_AMP / 2) * s, y0 + rh / 2);
      ctx.strokeStyle = COL.line; ctx.beginPath(); ctx.moveTo(0, y0 + rh); ctx.lineTo(W, y0 + rh); ctx.stroke();
    }
    // الرأس المثبّت
    const hh = HDR * s;
    ctx.fillStyle = COL.nav; ctx.fillRect(0, 0, W, hh);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, mAvail, hh); ctx.clip();
    for (let m = 0; m < 12; m++) {
      const xr = W - FW * s - m * CW * s + T.panX; const xl = xr - CW * s; if (xr < 0 || xl > mAvail) continue;
      const isNow = `${year}-${String(m + 1).padStart(2, '0')}` === nowYM;
      if (isNow) { ctx.fillStyle = COL.amber; ctx.beginPath(); ctx.roundRect(xl + 3 * s, 6 * s, CW * s - 6 * s, hh - 12 * s, 7 * s); ctx.fill(); }
      ctx.fillStyle = isNow ? '#4A2F00' : '#fff'; ctx.font = FONT(800, 16 * s); ctx.textAlign = 'center'; ctx.direction = 'ltr'; ctx.fillText(String(m + 1), xl + CW * s / 2, hh / 2); ctx.direction = 'rtl';
    }
    ctx.restore();
    ctx.fillStyle = COL.nav; ctx.fillRect(W - FW * s, 0, FW * s, hh);
    ctx.fillStyle = '#fff'; ctx.font = FONT(800, 13 * s); ctx.textAlign = 'center'; ctx.fillText('ت', W - C_NO * s / 2, hh / 2);
    ctx.textAlign = 'right'; ctx.fillText('اسم الزبون', W - C_NO * s - 6 * s, hh / 2);
    ctx.textAlign = 'center'; ctx.fillText('أمب', W - (C_NO + C_NAME + C_AMP / 2) * s, hh / 2);
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(0, hh - 1, W, 1);
  }
  const frame = () => { raf = 0; if (dirty) draw(); };
  const request = () => { dirty = true; if (!raf) raf = requestAnimationFrame(frame); };

  /* ───── اللمس ───── */
  const ptrs = new Map(); let pan = null; let pinch = null; let fling = 0; let lastTap = { t: 0, x: 0, y: 0 };
  const stopFling = () => { cancelAnimationFrame(fling); fling = 0; };
  const rel = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const dist = () => { const [a, b] = [...ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const mid = () => { const [a, b] = [...ptrs.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const hit = (x, y) => {
    const s = T.s; if (y < HDR * s || !data.rows.length) return null;
    const i = rowAt((y - HDR * s + T.panY) / s); const r = data.rows[i]; if (!r || r.t !== 's') return null;
    if (x >= W - FW * s) { const u = (W - x) / s; return { sub: r.sub, col: u <= C_NO ? 'no' : u <= C_NO + C_NAME ? 'name' : 'amps' }; }
    const um = (W - FW * s + T.panX - x) / s; const m = Math.floor(um / CW);
    return m >= 0 && m < 12 ? { sub: r.sub, col: 'month', m: m + 1 } : null;
  };
  // النقر على رأس مجموعة (بورد/فيز/كابينة) يطويها أو يوسّعها
  const toggleAt = (x, y) => {
    const s = T.s; if (y < HDR * s || !data.rows.length) return false;
    const r = data.rows[rowAt((y - HDR * s + T.panY) / s)]; if (!r || r.t !== 'g') return false;
    if (query && String(query()).trim()) return true; // أثناء البحث تبقى المجموعات مفتوحة
    if (COLL.has(r.key)) COLL.delete(r.key); else COLL.add(r.key);
    data = buildRows(query ? query() : ''); clamp(); request(); return true;
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId); stopFling(); T.busy = true;
    ptrs.set(e.pointerId, rel(e));
    if (ptrs.size === 1) {
      const p = rel(e); const me = { x: p.x, y: p.y, t: performance.now(), moved: 0, vx: 0, vy: 0, lt: performance.now(), held: false }; pan = me;
      // ضغطة مطولة (نصف ثانية دون حركة): يعالجها onHold (اسم المشترك ← تغيير الموقع)
      const h = onHold && hit(p.x, p.y);
      if (h) setTimeout(() => { if (pan === me && me.moved < 9 && ptrs.size === 1 && onHold(h)) { me.held = true; lastTap = { t: 0, x: 0, y: 0 }; } }, 550);
    } else if (ptrs.size === 2) { pan = null; pinch = { d: dist(), s: T.s }; }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const p = rel(e); const prev = ptrs.get(e.pointerId); ptrs.set(e.pointerId, p);
    if (ptrs.size >= 2 && pinch) {
      const m = mid(); zoomAt(m.x, m.y, pinch.s * dist() / pinch.d); request();
    } else if (pan && !pan.held) {
      const dx = p.x - prev.x; const dy = p.y - prev.y; pan.moved += Math.abs(dx) + Math.abs(dy);
      const now = performance.now(); const dt = Math.max(1, now - pan.lt); pan.vx = 0.8 * pan.vx + 0.2 * dx / dt; pan.vy = 0.8 * pan.vy + 0.2 * dy / dt; pan.lt = now;
      T.panX += dx; T.panY -= dy; clamp(); request();
    }
  });
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const p = rel(e); ptrs.delete(e.pointerId);
    if (pinch && ptrs.size < 2) pinch = null;
    if (pan && ptrs.size === 0) {
      const dur = performance.now() - pan.t;
      if (pan.held) { /* انتهت ضغطة مطولة */ }
      else if (pan.moved < 9 && dur < 500) {
        const now = performance.now();
        if (now - lastTap.t < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) { zoomAt(p.x, p.y, T.s < 1.4 ? T.s * 2 : 0.75); request(); lastTap = { t: 0, x: 0, y: 0 }; }
        else if (toggleAt(p.x, p.y)) { lastTap = { t: 0, x: 0, y: 0 }; }
        else { lastTap = { t: now, x: p.x, y: p.y }; const h = hit(p.x, p.y); if (h && onTap) setTimeout(() => { if (lastTap.t === now) onTap(h); }, 330); }
      } else if (Math.hypot(pan.vx, pan.vy) > 0.25) {
        let vx = pan.vx * 16; let vy = pan.vy * 16;
        const step = () => { vx *= 0.95; vy *= 0.95; T.panX += vx; T.panY -= vy; clamp(); request(); if (Math.hypot(vx, vy) > 0.4) fling = requestAnimationFrame(step); else fling = 0; };
        fling = requestAnimationFrame(step);
      }
      pan = null;
    }
    if (ptrs.size === 0) setTimeout(() => { T.busy = false; }, 250);
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); const p = rel(e);
    if (e.ctrlKey || e.metaKey) zoomAt(p.x, p.y, T.s * Math.exp(-e.deltaY * 0.0015));
    else { T.panX -= e.deltaX; T.panY += e.deltaY; clamp(); }
    request();
  }, { passive: false });
  const onResize = () => { size(); request(); };
  window.addEventListener('resize', onResize);

  cur = {
    cleanup() { window.removeEventListener('resize', onResize); cancelAnimationFrame(raf); stopFling(); T.busy = false; },
    zoom(f) { zoomAt(W / 2, H / 2, T.s * f); request(); },
    fit() { T.s = fitScale(); T.panX = 0; T.panY = 0; clamp(); request(); },
    refresh() { data = buildRows(query ? query() : ''); T.panY = 0; clamp(); request(); },
    fitAll() { T.s = Math.max(0.35, W / (FW + MW)); T.panX = 0; clamp(); request(); },
  };
  size(); draw();
}
export const zoomBy = (f) => cur && cur.zoom(f);
export const fitView = () => cur && cur.fit();
export const fitAll = () => cur && cur.fitAll();
export const tableRefresh = () => cur && cur.refresh();
