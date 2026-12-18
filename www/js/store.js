// المخزن: كل البيانات في الذاكرة + حفظ تلقائي في IndexedDB.
// كل سجل له id فريد وتاريخ تعديل وعلامة حذف ناعم، ليصلح للمزامنة السحابية لاحقًا.
import { leastUsedIcon } from './avatars.js';
import { uid, ymNow, ymAdd, ymIdx, ymLabel, ymRange, ymParse, normDigits, parseNum, fmtNum, shortGen, shortPhase, CUR } from './util.js';

const fmtMoney = (n) => `${fmtNum(n)} ${CUR}`;

const DB_NAME = 'generator-show-54';
const STORE = 'kv';
const KEY = 'db';
const LS_KEY = 'show54.db.v1';

let db = null;
let idx = null;
let saveTimer = null;
const listeners = new Set();

const blank = () => ({
  v: 1,
  deviceId: uid(),
  createdAt: Date.now(),
  settings: { pricePerAmp: 0, theme: 'auto', user: '', onboarded: false, sound: true, haptic: true, watch: true, autoPrint: true, volume: 1, sndVer: 2 },
  generators: [],
  phases: [],
  cabinets: [],
  connections: [],
  subscribers: [],
  records: {},
  debts: [],
  notes: [],
  receipts: [],
  ledger: [],
  parties: [],
  prices: [],
  profiles: [],
  chat: [],
  log: [],
  sync: { cfg: null, pushed: {}, lastPull: '', epoch: 0, ready: false, roster: null },
  settingsAt: 0,
});

/* ───────── التخزين ───────── */
const openIdb = () =>
  new Promise((res, rej) => {
    if (!globalThis.indexedDB) return rej(new Error('no-idb'));
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

async function readRaw() {
  try {
    const d = await openIdb();
    const v = await new Promise((res, rej) => {
      const q = d.transaction(STORE).objectStore(STORE).get(KEY);
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    if (v) return v;
  } catch (e) { /* نكمل على localStorage */ }
  try { return localStorage.getItem(LS_KEY); } catch (e) { return null; }
}

async function writeRaw(json) {
  try {
    const d = await openIdb();
    await new Promise((res, rej) => {
      const t = d.transaction(STORE, 'readwrite');
      t.objectStore(STORE).put(json, KEY);
      t.oncomplete = res;
      t.onerror = () => rej(t.error);
    });
    return;
  } catch (e) { /* نجرب localStorage */ }
  try { localStorage.setItem(LS_KEY, json); } catch (e) { /* لا شيء */ }
}

export async function load() {
  const raw = await readRaw();
  db = blank();
  if (raw) {
    try { db = migrate(JSON.parse(raw)); } catch (e) { db = blank(); }
  }
  idx = null;
  if (!raw) { seedDemo(); await flush(); }
  return db;
}

function migrate(d) {
  const b = blank();
  const out = { ...b, ...d, settings: { ...b.settings, ...(d.settings || {}) } };
  delete out.settings.currency; delete out.settings.digits;
  // الأصوات الجديدة (ملفات مسجّلة): نمسح خيارات الأنماط القديمة، ومستوى الصوت الافتراضي القديم 80% يصير 100%
  for (const k of ['sndTouch', 'sndNotify', 'sndDone']) delete out.settings[k];
  if (!d.settings || !d.settings.sndVer) { out.settings.sndVer = 2; if (!d.settings || d.settings.volume === undefined || d.settings.volume === 0.8) out.settings.volume = 1; }
  for (const k of ['generators', 'phases', 'cabinets', 'connections', 'subscribers', 'debts', 'notes', 'log', 'receipts', 'ledger', 'parties', 'prices', 'profiles', 'chat']) {
    if (!Array.isArray(out[k])) out[k] = [];
  }
  if (!out.records || typeof out.records !== 'object') out.records = {};
  if (!out.sync || typeof out.sync !== 'object') out.sync = { cfg: null, pushed: {}, lastPull: '' };
  // نسخ قديمة كانت مسجّلة الدخول قبل ظهور علامة «اكتمل أول سحب»: تُعدّ مكتملة. أما الدخول الجديد فيبدأ بمسح كامل وسحب من السحابة
  if (out.sync.ready === undefined) out.sync.ready = !!out.sync.cfg;
  if (out.sync.roster === undefined) out.sync.roster = null;
  return out;
}

export const flush = () => { clearTimeout(saveTimer); saveTimer = null; if (db) return writeRaw(JSON.stringify(db)); };
const scheduleSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 250); };

function changed(src) {
  idx = null;
  scheduleSave();
  listeners.forEach((f) => f(src));
}
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

/* ───────── أساسيات ───────── */
const SHARED_SETTINGS = ['pricePerAmp'];
export const SYNC_KINDS = ['generators', 'phases', 'cabinets', 'connections', 'subscribers', 'debts', 'notes', 'records', 'log', 'receipts', 'ledger', 'parties', 'prices', 'profiles', 'chat'];
export const settings = () => db.settings;
export const raw = () => db;
export const live = (k) => db[k].filter((x) => !x.deleted);
// اسم المنفّذ: من جلسة الحساب المسجَّل دخوله (المصدر الموثوق)، وإلا الاسم المحلي. لا يبقى فارغًا حتى لو مُسح الاسم المحلي.
export const actor = () => (db.sync && db.sync.cfg && db.sync.cfg.user && db.sync.cfg.user.display) || db.settings.user || '';
const actorId = () => (db.sync && db.sync.cfg && db.sync.cfg.user && db.sync.cfg.user.id) || db.settings.uid || '';
const stamp = (o) => { o.updatedAt = Date.now(); o.by = actor(); o.byId = actorId(); return o; };
// اسم من نفّذ الحركة، مع احتياطات للسجلات القديمة التي بلا اسم (من الملف الشخصي أو سجل النشاط أو سجل الشهر)
export function byName(x) {
  if (!x) return '';
  if (x.by) return x.by;
  if (x.byId) {
    const pf = db.profiles.find((q) => !q.deleted && q.id === x.byId); if (pf && pf.name) return pf.name;
    const r = db.sync.roster && db.sync.roster.find((u) => u.id === x.byId); if (r && r.display) return r.display;
  }
  if (x.id) { const l = db.log.find((q) => q.ref === x.id && q.by); if (l) return l.by; }
  if (x.items && x.subId) for (const it of x.items) { const r = db.records[`${x.subId}|${it.ym}`]; if (r && r.by) return r.by; }
  return '';
}

export function setSetting(k, v) {
  db.settings[k] = v;
  if (SHARED_SETTINGS.includes(k)) db.settingsAt = Date.now();
  changed();
}
export function add(k, o) {
  const rec = stamp({ id: uid(), createdAt: Date.now(), createdBy: actor(), ...o });
  db[k].push(rec);
  changed();
  return rec;
}
export function upd(k, id, patch) {
  const o = db[k].find((x) => x.id === id);
  if (!o) return null;
  Object.assign(o, patch);
  stamp(o);
  changed();
  return o;
}
export function logAct(text, subId, k, ref) {
  const e = { id: uid(), at: Date.now(), by: actor(), byId: actorId(), text };
  if (subId) e.subId = subId;
  if (k) e.k = k;
  if (ref) e.ref = ref; // معرّف الوصل/القيد المرتبط (لفتح تفاصيله من سجل النشاط)
  e.updatedAt = e.at;
  db.log.unshift(e);
  if (db.log.length > 400) db.log.length = 400;
}

/* ───────── الفهرس ───────── */
function build() {
  const I = {
    gen: new Map(), phase: new Map(), cab: new Map(), conn: new Map(), sub: new Map(),
    phasesByGen: new Map(), cabsByPhase: new Map(), connsByCab: new Map(), subsByConn: new Map(),
    debtsBySub: new Map(), crUsed: new Map(), notesOpen: 0, ym: ymNow(), pc: new Map(), dc: new Map(), prices: [],
  };
  const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  for (const g of live('generators')) I.gen.set(g.id, g);
  for (const p of live('phases')) if (I.gen.has(p.generatorId)) { I.phase.set(p.id, p); push(I.phasesByGen, p.generatorId, p); }
  for (const c of live('cabinets')) if (I.phase.has(c.phaseId)) { I.cab.set(c.id, c); push(I.cabsByPhase, c.phaseId, c); }
  for (const c of live('connections')) if (I.cab.has(c.cabinetId)) { I.conn.set(c.id, c); push(I.connsByCab, c.cabinetId, c); }
  for (const s of live('subscribers')) if (I.conn.has(s.connectionId)) { I.sub.set(s.id, s); push(I.subsByConn, s.connectionId, s); }
  for (const d of live('debts')) push(I.debtsBySub, d.subId, d);
  // «له علينا» المخصوم عند التسديد (يُحمل في الوصل نفسه فيمرّ بصلاحية التسديد): وصل استلام +، ووصل إلغاء −
  for (const r of live('receipts')) if (r.credit) I.crUsed.set(r.subId, (I.crUsed.get(r.subId) || 0) + (r.kind === 'cancel' ? -r.credit : r.credit));
  for (const n of live('notes')) if (!n.done && !n.special) I.notesOpen++;
  I.prices = live('prices').sort((a, b) => (a.ym < b.ym ? -1 : a.ym > b.ym ? 1 : 0));
  I.pmap = new Map(I.prices.map((p) => [p.ym, p]));
  const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.createdAt - b.createdAt);
  [I.phasesByGen, I.cabsByPhase].forEach((m) => m.forEach((a) => a.sort(byOrder)));
  I.connsByCab.forEach((a) => a.sort((x, y) => (x.no ?? 0) - (y.no ?? 0) || x.createdAt - y.createdAt));
  I.subsByConn.forEach((a) => a.sort((x, y) => x.createdAt - y.createdAt));
  return I;
}
export const ix = () => (idx && idx.ym === ymNow() ? idx : (idx = build()));

export const generators = () => [...ix().gen.values()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt - b.createdAt);
export const phasesOf = (genId) => ix().phasesByGen.get(genId) || [];
export const cabinetsOf = (phaseId) => ix().cabsByPhase.get(phaseId) || [];
export const connsOf = (cabId) => ix().connsByCab.get(cabId) || [];
export const subsOfConn = (connId) => ix().subsByConn.get(connId) || [];
export const allSubs = () => [...ix().sub.values()];
export const subsOfCab = (cabId) => connsOf(cabId).flatMap((c) => subsOfConn(c.id));
export const subsOfPhase = (pid) => cabinetsOf(pid).flatMap((c) => subsOfCab(c.id));
export const subsOfGen = (gid) => phasesOf(gid).flatMap((p) => subsOfPhase(p.id));

export function pathOf(sub) {
  const I = ix();
  const conn = I.conn.get(sub.connectionId);
  const cab = conn && I.cab.get(conn.cabinetId);
  const phase = cab && I.phase.get(cab.phaseId);
  const gen = phase && I.gen.get(phase.generatorId);
  return { conn, cab, phase, gen };
}
export const pathText = (sub) => {
  const { cab, phase, gen } = pathOf(sub);
  const showGen = ix().gen.size > 1;
  return [showGen && gen && shortGen(gen.name), phase && shortPhase(phase.name), cab && cab.name].filter(Boolean).join(' › ');
};

/* ───────── الأسعار والاستحقاق ───────── */
// التسعيرة شهرية ويدوية: لكل شهر سجل prices={ym, price, byGen}. الشهر الذي لم تُحدَّد تسعيرته = غير محدد (0) ولا يرث من غيره.
export function priceFor(ym, genId) {
  const I = ix(); const key = `${ym}|${genId || ''}`;
  let v = I.pc.get(key);
  if (v === undefined) {
    const r = I.pmap.get(ym);
    const own = r && genId && r.byGen && r.byGen[genId] > 0 ? r.byGen[genId] : 0;
    v = own || (r ? r.price || 0 : 0);
    I.pc.set(key, v);
  }
  return v;
}
export const priceOwn = (ym) => ix().pmap.get(ym) || null;
export const priceOfGen = (genId, ym = ymNow()) => priceFor(ym, genId);
export function setPrice(ym, price, byGen = {}, from = '', to = '') {
  const clean = {};
  for (const [g, v] of Object.entries(byGen)) if (v > 0) clean[g] = v;
  const cur = db.prices.find((p) => p.ym === ym);
  const patch = { ym, price, byGen: clean, from: from || '', to: to || '', deleted: false };
  if (cur) { Object.assign(cur, patch); stamp(cur); } else { db.prices.push(stamp({ id: `p-${ym}`, createdAt: Date.now(), createdBy: actor(), ...patch })); }
  logAct(`تسعيرة ${ym}: ${price}`, null, 'price');
  changed();
}
export function clearPrice(ym) {
  const cur = db.prices.find((p) => p.ym === ym && !p.deleted);
  if (!cur) return;
  cur.deleted = true; stamp(cur); logAct(`إلغاء تسعيرة ${ym}`, null, 'price'); changed();
}
// فترة التسعيرة المعروضة في الوصل (من تاريخ إلى تاريخ، صيغة YYYY-MM-DD): المحددة يدويًا أو الشهر كاملًا
export function periodOf(ym) {
  const p = ix().pmap.get(ym); const { y, m } = ymParse(ym); const q = (n) => String(n).padStart(2, '0');
  if (p && p.from && p.to) return { from: p.from, to: p.to, custom: true };
  return { from: `${y}-${q(m)}-01`, to: `${y}-${q(m)}-${q(new Date(y, m, 0).getDate())}`, custom: false };
}
// أمبيرات المشترك في شهر معيّن: المعدَّلة لذلك الشهر وحده (ampsBy) وإلا الأمبيرات الحالية
export const ampsFor = (sub, ym) => { const a = sub.ampsBy && ym ? sub.ampsBy[ym] : 0; return a > 0 ? a : sub.amps || 0; };
/* ── إيقاف المشترك المؤقت (sub.pauses = [{id, from, to}] تواريخ YYYY-MM-DD) ──
   الأيام المطفأة: من تاريخ الإيقاف (يومه مطفأ) إلى ما قبل تاريخ الاستئناف (يوم الاستئناف يعمل)؛ to فارغ = مفتوح حتى الاستئناف.
   اشتراك الشهر = السعر الكامل × الأيام الفعالة ÷ أيام الشهر (حساب دقيق يُقرَّب لأقرب دينار فقط). */
const pad2 = (n) => String(n).padStart(2, '0');
export const isoOf = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;
export const todayISO = () => { const d = new Date(); return isoOf(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
export const pausesOf = (sub) => (sub.pauses || []).filter((p) => p && p.from).slice().sort((a, b) => (a.from < b.from ? -1 : 1));
export const daysIn = (ym) => { const { y, m } = ymParse(ym); return new Date(y, m, 0).getDate(); };
const offOn = (ps, iso) => ps.some((p) => p.from <= iso && (!p.to || iso < p.to));
// عدد الأيام المطفأة في الشهر
export function offDaysWith(ps, ym) {
  if (!ps || !ps.length) return 0;
  const { y, m } = ymParse(ym); const n = daysIn(ym); let c = 0;
  for (let d = 1; d <= n; d++) if (offOn(ps, isoOf(y, m, d))) c++;
  return c;
}
export const activeDays = (sub, ym) => daysIn(ym) - offDaysWith(sub.pauses, ym);
export const hasPause = (sub, ym) => !!(sub.pauses && sub.pauses.length) && offDaysWith(sub.pauses, ym) > 0;
export const monthPaused = (sub, ym) => !!(sub.pauses && sub.pauses.length) && offDaysWith(sub.pauses, ym) >= daysIn(ym);
export const pausedNow = (sub) => !!(sub.pauses && sub.pauses.length) && offOn(pausesOf(sub), todayISO());
// أيام احتساب الشهر: المحددة يدويًا للشهر (sub.daysBy، من الاستيراد) وإلا الأيام الفعالة بعد الإيقاف
export const billDays = (sub, ym, ps) => {
  const n = daysIn(ym); const d = sub.daysBy && sub.daysBy[ym];
  if (d > 0) return Math.min(d, n);
  return n - offDaysWith(ps === undefined ? sub.pauses : ps, ym);
};
// الحساب دقيق: السعر × الأمبيرات × أيام الاحتساب ÷ أيام الشهر، مقرّبًا لأقرب دينار فقط
export const calcDue = (amps, price, act, n) => {
  const full = (amps || 0) * (price || 0);
  if (act >= n) return Math.round(full);
  if (act <= 0) return 0;
  return Math.round((full * act) / n);
};
// «غير مشترك» في شهر: sub.nonsub = {YYYY-MM: سبب (نص حر، قد يكون فارغًا)} — لا اشتراك ولا دين لذلك الشهر
export const isNonsub = (sub, ym) => !!(sub.nonsub && sub.nonsub[ym] !== undefined && sub.nonsub[ym] !== null);
export const hasNonsub = (sub) => !!sub.nonsub && Object.keys(sub.nonsub).length > 0;
export const hasAnyPause = (sub) => !!(sub.pauses && sub.pauses.length);
export function dueWith(sub, ym, ps) {
  if (isNonsub(sub, ym) || (sub.xfer && sub.xfer[ym])) return 0;
  return calcDue(ampsFor(sub, ym), priceFor(ym, pathOf(sub).gen?.id), billDays(sub, ym, ps), daysIn(ym));
}
export const dueOf = (sub, ym = ymNow()) => dueWith(sub, ym, sub.pauses);
// تحقق من فترة إيقاف: يعيد نص الخطأ أو ''
export function pauseError(sub, from, to, ignoreId) {
  if (!from) return 'حدد تاريخ الإيقاف';
  if (to && to <= from) return 'تاريخ الاستئناف يجب أن يكون بعد تاريخ الإيقاف';
  for (const p of pausesOf(sub)) {
    if (p.id === ignoreId) continue;
    if (p.from < (to || '9999-99-99') && from < (p.to || '9999-99-99')) return p.to ? 'تتداخل مع فترة إيقاف أخرى لهذا المشترك' : 'يوجد إيقاف مفتوح لم يُستأنف بعد، استأنفه أولًا';
  }
  return '';
}
const fmtD = (iso) => iso.replace(/-/g, '/');
function savePauses(sub, list, text) {
  upd('subscribers', sub.id, { pauses: list });
  logAct(`${text}: ${sub.name}`, sub.id, 'sub');
}
export function addPause(subId, from, to, reason = '') {
  const sub = ix().sub.get(subId); if (!sub) return 'مشترك غير موجود';
  const err = pauseError(sub, from, to); if (err) return err;
  savePauses(sub, [...(sub.pauses || []), { id: uid(), from, to: to || '', ...(reason ? { reason } : {}) }], to ? `إيقاف من ${fmtD(from)} حتى ${fmtD(to)}` : `إيقاف مؤقت من ${fmtD(from)}`);
  return '';
}
export function editPause(subId, pid, from, to, reason) {
  const sub = ix().sub.get(subId); if (!sub) return 'مشترك غير موجود';
  const err = pauseError(sub, from, to, pid); if (err) return err;
  savePauses(sub, (sub.pauses || []).map((p) => (p.id === pid ? { ...p, from, to: to || '', ...(reason !== undefined ? { reason } : {}) } : p)), `تعديل إيقاف (${fmtD(from)}${to ? ' ← ' + fmtD(to) : ''})`);
  return '';
}
export function resumePause(subId, pid, date) {
  const sub = ix().sub.get(subId); const p = sub && (sub.pauses || []).find((x) => x.id === pid); if (!p) return 'الإيقاف غير موجود';
  if (date <= p.from) return 'تاريخ الاستئناف يجب أن يكون بعد تاريخ الإيقاف';
  const err = pauseError(sub, p.from, date, pid); if (err) return err;
  savePauses(sub, sub.pauses.map((x) => (x.id === pid ? { ...x, to: date } : x)), `استئناف اشتراك في ${fmtD(date)}`);
  return '';
}
export function removePause(subId, pid) {
  const sub = ix().sub.get(subId); if (!sub) return null;
  const prev = sub.pauses || [];
  savePauses(sub, prev.filter((p) => p.id !== pid), 'حذف إيقاف');
  return prev;
}
// استيراد/تعديل مشترك سابق: أمبيرات وأيام كل شهر + تسجيل الأشهر المسددة بلا وصل ولا واردات (قيد في records فقط، imp:true)
// الشهر المسدد بوصل حقيقي (قيد بلا imp) لا يُمسّ. إلغاء «مسدد» لشهر مستورد يحذف قيده.
export const isImportedPay = (r) => !!(r && !r.deleted && r.imp);
export function importedSubs() {
  const ids = new Set(); for (const r of Object.values(db.records)) if (isImportedPay(r)) ids.add(r.subId);
  return allSubs().filter((x) => x.imported || ids.has(x.id));
}
export function importMonths(subId, rows) {
  const sub = ix().sub.get(subId); if (!sub) return 0;
  const lockedOf = (ym) => { const r = rec(subId, ym); return !!(r && !r.imp && (r.paid || 0) > 0); };
  const ampsBy = { ...(sub.ampsBy || {}) }; const daysBy = { ...(sub.daysBy || {}) }; const nonsub = { ...(sub.nonsub || {}) };
  for (const r of rows) {
    if (lockedOf(r.ym)) continue;
    if (r.ns) nonsub[r.ym] = r.nr || ''; else delete nonsub[r.ym];
    if (r.amps > 0 && r.amps !== sub.amps) ampsBy[r.ym] = r.amps; else delete ampsBy[r.ym];
    if (r.days > 0 && r.days < daysIn(r.ym)) daysBy[r.ym] = r.days; else delete daysBy[r.ym];
  }
  upd('subscribers', subId, { ampsBy, daysBy, nonsub, imported: true });
  const t = Date.now(); const by = actor(); let paid = 0;
  const s2 = ix().sub.get(subId);
  for (const r of rows) {
    if (lockedOf(r.ym)) continue;
    const k = `${subId}|${r.ym}`; const cur = rec(subId, r.ym);
    const due = r.paid && !r.ns ? dueOf(s2, r.ym) : 0;
    if (r.paid && due > 0) {
      db.records[k] = { id: k, subId, ym: r.ym, due, paid: due, at: cur && cur.imp ? cur.at : t, by, byId: actorId(), imp: true, updatedAt: t, deleted: false };
      paid++;
    } else if (cur && cur.imp) { cur.deleted = true; cur.updatedAt = t; }
  }
  changed();
  return paid;
}
// قيود «نطلبه» (دين عليه) و«يطلبنا» (له علينا) لكل شهر في الاستيراد: rows [{ym, dk:'debt'|'credit'|'', da}]
export function importDebts(subId, rows) {
  let n = 0;
  for (const r of rows) {
    const ex = live('debts').filter((d) => d.subId === subId && d.imp && d.ym === r.ym);
    const want = r.dk && r.da > 0 ? { kind: r.dk, amount: Math.round(r.da) } : null;
    if (!want) { ex.forEach((d) => upd('debts', d.id, { deleted: true })); continue; }
    ex.slice(1).forEach((d) => upd('debts', d.id, { deleted: true }));
    if (ex[0]) { if (ex[0].kind !== want.kind || ex[0].amount !== want.amount) upd('debts', ex[0].id, want); }
    else { addDebtEntry({ subId, ...want, note: `شهر ${ymLabel(r.ym)}`, ym: r.ym, imp: true }); }
    n++;
  }
  return n;
}
export function restorePauses(subId, list) { const sub = ix().sub.get(subId); if (sub) upd('subscribers', subId, { pauses: list }); }
// تعديل أمبيرات شهر واحد فقط (للأشهر غير المسددة أو الناقصة) وإعادة حساب مستحقه
export function setMonthAmps(subId, ym, amps) {
  const sub = ix().sub.get(subId); if (!sub || !(amps > 0) || ampsFor(sub, ym) === amps) return false;
  const k = `${subId}|${ym}`; const r = db.records[k]; const cur = r && !r.deleted ? r : null;
  if (cur && (cur.paid || 0) >= (cur.due || 0)) return false; // الشهر المسدد لا يُعدَّل
  const from = ampsFor(sub, ym);
  upd('subscribers', subId, { ampsBy: { ...(sub.ampsBy || {}), [ym]: amps } });
  if (cur) { cur.due = Math.round(amps * priceFor(ym, pathOf(sub).gen?.id)); cur.updatedAt = Date.now(); }
  logAct(`أمبيرات شهر ${ym} لـ ${sub.name}: من ${fmtNum(from)} إلى ${fmtNum(amps)}`, subId, 'sub');
  changed();
  return true;
}

export function rec(subId, ym) {
  const r = db.records[`${subId}|${ym}`];
  return r && !r.deleted ? r : null;
}
// السجل حتى لو أُلغي (لعرض من ألغى ومتى)
export const recAny = (subId, ym) => db.records[`${subId}|${ym}`] || null;
export const paidOf = (subId, ym) => (rec(subId, ym) ? rec(subId, ym).paid || 0 : 0);
export function monthDue(sub, ym) { const r = rec(sub.id, ym); return r ? r.due || 0 : dueOf(sub, ym); }
export const remainOf = (sub, ym) => Math.max(0, monthDue(sub, ym) - paidOf(sub.id, ym));
// حسابات بلا احتساب: «بدون أمبيرية» أو «أمبيرية مجانية» (sub.ampMode = none | free، وamps = 0): تُنشأ كحسابات فقط
export const billable = (sub) => !sub.ampMode;
export const ampLabel = (sub) => (sub.ampMode === 'free' ? 'أمبيرية مجانية' : sub.ampMode === 'none' ? 'بدون أمبيرية' : `${fmtNum(sub.amps)} أمبير`);
export function monthState(sub, ym) {
  if (sub.ampMode) return 'off';
  if (sub.xfer && sub.xfer[ym]) return 'xfer'; // شهر حُوِّل دينه إلى مشترك آخر
  const r = rec(sub.id, ym);
  if (r) return (r.paid || 0) >= (r.due || 0) ? 'paid' : 'partial';
  if (ymIdx(ym) < ymIdx(sub.startYM || ymNow())) return 'before';
  if (isNonsub(sub, ym)) return 'nosub';
  if (monthPaused(sub, ym)) return 'paused';
  if (ymIdx(ym) > ymIdx(ymNow())) return 'future';
  return 'unpaid';
}
export function unpaidMonths(sub) {
  if (sub.ampMode) return [];
  const now = ymNow();
  const start = sub.startYM || now;
  if (ymIdx(start) > ymIdx(now)) return [];
  return ymRange(start, now).filter((m) => { const k = monthState(sub, m); return k === 'unpaid' || k === 'partial'; });
}
// رصيد القيود اليدوية: موجب = على المشترك، سالب = للمشترك علينا.
// debt: دين عليه (+) · payment: سدّد من دينه (−) · credit: طلب المشترك، له علينا (−) · refund: سدّدنا له (+)
// ويُضاف ما خُصم من «له علينا» عند تسديد الأشهر (receipts[].credit) فيقلّ الرصيد له
export function manualBalance(subId) {
  return (ix().debtsBySub.get(subId) || []).reduce((t, d) => t + (d.kind === 'payment' || d.kind === 'credit' ? -d.amount : d.amount), 0) + (ix().crUsed.get(subId) || 0);
}
// مخزَّنة لكل نسخة من الفهرس (تُمسح تلقائيًا عند أي تغيير) لأن الشاشات تستدعيها آلاف المرات
export function debtOf(sub) {
  const I = ix(); let v = I.dc.get(sub.id);
  if (v) return v;
  const all = sub.active === false ? [] : unpaidMonths(sub);
  // الأشهر بلا تسعيرة لا تُحسب مبالغ ولا تُسدَّد (التسعير يدوي لكل شهر)
  const months = all.filter((m) => monthDue(sub, m) > 0);
  const noPrice = all.filter((m) => monthDue(sub, m) <= 0);
  const monthsAmount = months.reduce((t, m) => t + remainOf(sub, m), 0);
  const bal = manualBalance(sub.id);
  const manual = Math.max(0, bal);
  const unpaidN = months.filter((m) => monthState(sub, m) === 'unpaid').length;
  v = { months, noPrice, monthsAmount, manual, credit: Math.max(0, -bal), unpaidN, total: monthsAmount + manual };
  I.dc.set(sub.id, v);
  return v;
}
// حالة عامة للعرض في القوائم
export function statusOf(sub) {
  if (sub.active === false) return { k: 'off', text: 'موقوف' };
  if (sub.ampMode) return { k: 'free', text: sub.ampMode === 'free' ? 'مجانية' : 'بدون أمبيرية' };
  const d = debtOf(sub);
  const n = d.months.length;
  if (n === 0 && d.manual === 0 && pausedNow(sub)) return { k: 'off', text: 'موقوف مؤقتًا', n };
  if (n === 0 && d.manual === 0 && d.noPrice.length) return { k: 'nopr', text: 'بلا تسعيرة', n };
  if (n === 0 && d.manual === 0) return { k: 'paid', text: 'مسدد', n };
  if (n === 0) return { k: 'debt', text: 'دين مسجّل', n };
  if (n === 1 && d.months[0] === ymNow()) return { k: 'due', text: 'مستحق', n };
  return { k: 'debt', text: n === 2 ? 'متأخر شهران' : `متأخر ${n} ${n > 10 ? 'شهرًا' : n > 2 ? 'أشهر' : 'شهر'}`, n };
}

// لون المشترك في القوائم (نفس ألوان مربعات الأشهر): أصفر متأخر أكثر من شهر · أحمر عليه شهر · أزرق ناقص · أخضر مسدد؛ بلا لون: موقوف/مجاني/بلا تسعيرة
export function subTone(sub) {
  if (sub.active === false || sub.ampMode) return '';
  const d = debtOf(sub);
  if (!d.months.length && !d.manual && pausedNow(sub)) return '';
  if (d.unpaidN > 1) return 'yellow';
  if (d.unpaidN === 1 || (!d.months.length && d.manual > 0)) return 'red';
  if (d.months.length) return 'blue';
  return d.noPrice.length ? '' : 'green';
}

// لون مربع الشهر: أخضر مسدد · أزرق ناقص · أحمر مستحق شهر واحد · أصفر مستحق أكثر من شهر
export function monthTone(sub, ym) {
  const k = monthState(sub, ym);
  if (k === 'paid') return 'green';
  if (k === 'partial') return 'partial';
  if (k === 'unpaid') return monthDue(sub, ym) <= 0 ? 'nopr' : debtOf(sub).unpaidN > 1 ? 'yellow' : 'red';
  return k; // before | future
}

export function stats(subs, ym = ymNow()) {
  const s = { count: subs.length, amps: 0, expected: 0, collected: 0, paidCount: 0, dueCount: 0, debt: 0, debtMonths: 0, manual: 0, debtors: 0 };
  for (const sub of subs) {
    if (sub.active === false) continue;
    if (!pausedNow(sub)) s.amps += sub.amps || 0;
    if (sub.ampMode) continue; // لا تُحتسب على اشتراكات ولا ديون
    const st = monthState(sub, ym);
    if (st !== 'before' && st !== 'nosub' && st !== 'xfer') { s.expected += dueOf(sub, ym); if (st !== 'paused') s.dueCount++; }
    if (st === 'paid' || st === 'partial' || st === 'xfer') { const rr = rec(sub.id, ym); if (rr) s.collected += rr.paid || 0; }
    if (st === 'paid') s.paidCount++;
    const d = debtOf(sub);
    s.debt += d.total; s.debtMonths += d.months.length; s.manual += d.manual;
    if (d.total > 0) s.debtors++;
  }
  return s;
}

/* ───────── العمليات ───────── */
export function nextNo(phaseId) {
  let max = 0;
  for (const cab of cabinetsOf(phaseId)) for (const c of connsOf(cab.id)) max = Math.max(max, c.no || 0);
  return max + 1;
}

export function addGenerator({ name, price }) {
  const g = add('generators', { name, price: price || null, order: ix().gen.size });
  ['فيز 1', 'فيز 2', 'فيز 3'].forEach((n, i) => add('phases', { generatorId: g.id, name: n, order: i }));
  logAct(`إضافة مولدة: ${name}`);
  return g;
}
export function addPhase({ generatorId, name }) {
  const n = phasesOf(generatorId).length;
  const p = add('phases', { generatorId, name: name || `فيز ${n + 1}`, order: n });
  logAct(`إضافة فيز: ${p.name}`);
  return p;
}
export function addCabinet({ phaseId, name }) {
  const c = add('cabinets', { phaseId, name, order: cabinetsOf(phaseId).length });
  logAct(`إضافة كابينة: ${name}`);
  return c;
}
// كابينة «خارج الكابينات» لكل فيز: يُضاف إليها من لا ينتمي لكابينة معيّنة (معرّفها ثابت لتتطابق بين الأجهزة)
export function looseCabinet(phaseId) {
  const id = `loose-${phaseId}`;
  const ex = db.cabinets.find((x) => x.id === id);
  if (ex) { if (ex.deleted) upd('cabinets', id, { deleted: false }); return ex; }
  return add('cabinets', { id, phaseId, name: 'خارج الكابينات', order: 9999, loose: true });
}
// تغيير أمبيرات مشترك مع حفظه تلقائيًا في «ملاحظات خاصة» (تعلية/توطية)
export function setAmps(subId, amps, note = '') {
  const sub = ix().sub.get(subId); if (!sub || !(amps > 0) || sub.amps === amps) return false;
  const from = sub.amps || 0;
  upd('subscribers', subId, { amps, ampMode: '' });
  addAmpsNote({ subId, from, to: amps, text: note, auto: true });
  return true;
}
export function addAmpsNote({ subId, from, to, text = '', auto = false }) {
  const dir = to > from ? 'up' : 'down';
  const name = ix().sub.get(subId)?.name || '';
  const n = add('notes', { special: true, kind: 'amps', dir, from, to, text, subId, auto, done: false });
  logAct(`${dir === 'up' ? 'تعلية' : 'توطية'} إنذارات ${name}: ${from} ← ${to}`, subId, 'note');
  return n;
}

export function addSubscriber({ name, amps, phone, startYM, startDay, cabinetId, connectionId, no, note, ampType, ampMode }) {
  let conn = connectionId ? ix().conn.get(connectionId) : null;
  if (!conn) {
    const phaseId = ix().cab.get(cabinetId)?.phaseId;
    conn = add('connections', { cabinetId, no: no || nextNo(phaseId), state: 'ok' });
  }
  const sub = add('subscribers', { connectionId: conn.id, name, amps: amps || 0, phone: phone || '', startYM: startYM || ymNow(), startDay: startDay || 1, active: true, note: note || '', ampType: ampType || '', ampMode: ampMode || '' });
  logAct(connectionId ? `إضافة شريك على الجوزة ${conn.no}: ${name}` : `إضافة مشترك: ${name} (جوزة ${conn.no})`, sub.id, 'sub');
  return sub;
}

export function totalRemain(subId, yms) {
  const sub = ix().sub.get(subId);
  return sub ? yms.reduce((t, m) => t + remainOf(sub, m), 0) : 0;
}
// رصيد «له علينا» المتاح للمشترك (طلب مسجّل لم يُسدَّد له)
export const creditOf = (subId) => Math.max(0, -manualBalance(subId));
// تسديد مبلغ (كامل أو ناقص) يُوزَّع على الأشهر بالترتيب، ويُسجَّل إيصال بالمستلم والوقت.
// useCredit: يُكمَّل نقص المبلغ من رصيد «له علينا» (المستلم 31 + له علينا 5 = شهر 36) ويُحمل خصمه في الوصل نفسه (credit) فيقلّ رصيد له علينا.
export function payAmount(subId, yms, amount, useCredit = false, discount = 0) {
  const sub = ix().sub.get(subId);
  if (!sub) return null;
  const list = [...new Set(yms)].sort();
  const cash = Math.max(0, Math.round(amount));
  const needOf = (ym) => { const cur = rec(subId, ym); const due = cur ? cur.due || 0 : dueOf(sub, ym); return { cur, due, need: Math.max(0, due - (cur ? cur.paid || 0 : 0)) }; };
  const needTotal = list.reduce((t, ym) => { const n = needOf(ym); return n.due > 0 ? t + n.need : t; }, 0);
  const disc = Math.min(Math.max(0, Math.round(discount)), Math.max(0, needTotal - cash)); // الخصم مسامحة: يُغلق الشهر ولا يُسجَّل دينًا
  const crUse = useCredit ? Math.min(creditOf(subId), Math.max(0, needTotal - cash - disc)) : 0;
  let left = cash + crUse + disc; let crLeft = crUse; let dcLeft = disc;
  const prev = {}; const items = []; const t = Date.now(); const by = actor();
  for (const ym of list) {
    const k = `${subId}|${ym}`;
    const { cur, due, need } = needOf(ym);
    const already = cur ? cur.paid || 0 : 0;
    if (due <= 0 || left <= 0 || need <= 0) continue; // شهر بلا تسعيرة (أو مسدد) لا يُسدَّد
    const take = Math.min(left, need);
    const cr = Math.min(crLeft, take); const dc = Math.min(dcLeft, take - cr);
    prev[k] = db.records[k] ? { ...db.records[k] } : null;
    db.records[k] = { id: k, subId, ym, due, paid: already + take, at: t, by, updatedAt: t, deleted: false, ...(cur && cur.cr || cr ? { cr: (cur ? cur.cr || 0 : 0) + cr } : {}), ...(cur && cur.dc || dc ? { dc: (cur ? cur.dc || 0 : 0) + dc } : {}) };
    items.push({ ym, amount: take, ...(cr ? { cr } : {}), ...(dc ? { dc } : {}) });
    left -= take; crLeft -= cr; dcLeft -= dc;
  }
  if (!items.length) return null;
  const taken = items.reduce((a, b) => a + b.amount, 0);
  const crUsed = items.reduce((a, b) => a + (b.cr || 0), 0);
  const dcUsed = items.reduce((a, b) => a + (b.dc || 0), 0);
  const total = taken - crUsed - dcUsed; // المبلغ المستلم نقدًا فقط
  const r = add('receipts', { subId, kind: 'pay', amount: total, items, at: t, ...(crUsed ? { credit: crUsed } : {}), ...(dcUsed ? { disc: dcUsed } : {}) });
  prev.__receipt = r.id;
  const short = Math.max(0, remainOfList(sub, list));
  logAct(`${total > 0 ? `استلام ${fmtMoney(total)} من ${sub.name}` : `تسديد من رصيد «له علينا» — ${sub.name}`}${crUsed ? `${total > 0 ? ' + ' : ' '}خصم له علينا ${fmtMoney(crUsed)}` : ''}${dcUsed ? ` (خصم مسامحة ${fmtMoney(dcUsed)})` : ''}${short ? ` (يتبقى ${fmtMoney(short)})` : ''}`, subId, 'pay', r.id);
  changed();
  return { prev, receipt: r, total, credit: crUsed, disc: dcUsed, short };
}
const remainOfList = (sub, list) => list.reduce((t, m) => t + remainOf(sub, m), 0);
// تسديد كامل المتبقي للأشهر: إن كان للمشترك «له علينا» يُخصم منه تلقائيًا فيُستلم الباقي فقط
export function payMonths(subId, yms) {
  const res = payAmount(subId, yms, Math.max(0, totalRemain(subId, yms) - creditOf(subId)), true);
  return res ? res.prev : null;
}
// ملخّص ما جرى في تسديد (لنص التوست): المستلم نقدًا والمخصوم من «له علينا»
export function payInfo(prev) {
  const rc = prev && db.receipts.find((x) => x.id === prev.__receipt);
  return rc ? { cash: rc.amount, credit: rc.credit || 0, disc: rc.disc || 0 } : { cash: 0, credit: 0, disc: 0 };
}
export function unpayMonth(subId, ym) {
  const k = `${subId}|${ym}`;
  const r = db.records[k];
  if (!r || r.deleted) return null;
  const prev = { [k]: { ...r } };
  r.deleted = true; r.updatedAt = Date.now(); r.cx = { by: actor(), at: r.updatedAt };
  const cr = Math.min(r.cr || 0, r.paid || 0); // ما سُدِّد من «له علينا» يعود إلى رصيد المشترك
  const dc = Math.min(r.dc || 0, (r.paid || 0) - cr); // الخصم يُلغى مع الشهر
  const rc = add('receipts', { subId, kind: 'cancel', amount: -((r.paid || 0) - cr - dc), items: [{ ym, amount: -(r.paid || 0) }], at: Date.now(), ...(cr ? { credit: cr } : {}), ...(dc ? { disc: dc } : {}) });
  prev.__receipt = rc.id;
  logAct(`إلغاء تسديد شهر ${ym} — ${ix().sub.get(subId)?.name || ''}${cr ? ` (يعود له علينا ${fmtMoney(cr)})` : ''}`, subId, 'cancel', rc.id);
  changed();
  return prev;
}
export function restoreRecords(prev) {
  for (const [k, v] of Object.entries(prev || {})) {
    if (k === '__receipt') {
      const rc = db.receipts.find((x) => x.id === v);
      if (rc) { rc.deleted = true; rc.updatedAt = Date.now(); }
    } else if (k === '__void') {
      const rc = db.receipts.find((x) => x.id === v);
      if (rc) { rc.voided = false; rc.updatedAt = Date.now(); }
    } else if (v) db.records[k] = { ...v, updatedAt: Date.now() };
    else if (db.records[k]) { db.records[k].deleted = true; db.records[k].updatedAt = Date.now(); }
  }
  changed();
}
export const logOf = (subId) => db.log.filter((l) => l.subId === subId);
export const receiptsOf = (subId) => live('receipts').filter((r) => r.subId === subId).sort((a, b) => b.at - a.at);

/* ───────── الواردات والصادرات ───────── */
// ledger: kind = in (وارد) | out (صادر/مصروف) | owe (مبلغ يطلبه الطرف مني، لا حركة نقد)
// kind = term: مصروف دَين بتحديد مدة {cat: الاسم، amount، due: YYYY-MM-DD، paid، paidAt، outId}؛ تسديده يُنشئ قيد out يدخل في المصروفات
export function addLedger({ kind, amount, cat, partyId, note, at, due }) {
  const e = add('ledger', { kind, amount, cat: cat || '', partyId: partyId || null, note: note || '', at: at || Date.now(), ...(kind === 'term' ? { due: due || '', paid: false } : {}) });
  const txt = { in: 'وارد خارجي', out: 'مصروف نقدي', owe: 'مطلوب لجهة', term: 'مصروف دَين بمدة' }[kind];
  logAct(`${txt} ${fmtMoney(amount)}${cat ? ' — ' + cat : ''}`, null, 'ledger');
  return e;
}
export function payTerm(id) {
  const e = live('ledger').find((x) => x.id === id && x.kind === 'term'); if (!e || e.paid) return false;
  const o = add('ledger', { kind: 'out', amount: e.amount, cat: e.cat, partyId: null, note: 'تسديد مصروف دَين بمدة', at: Date.now(), termId: id });
  upd('ledger', id, { paid: true, paidAt: Date.now(), outId: o.id });
  logAct(`تسديد مصروف دَين ${fmtMoney(e.amount)} — ${e.cat}`, null, 'ledger');
  return true;
}
export function unpayTerm(id) {
  const e = live('ledger').find((x) => x.id === id && x.kind === 'term'); if (!e || !e.paid) return false;
  if (e.outId) upd('ledger', e.outId, { deleted: true });
  upd('ledger', id, { paid: false, paidAt: 0, outId: '' });
  logAct(`إلغاء تسديد مصروف دَين ${fmtMoney(e.amount)} — ${e.cat}`, null, 'ledger');
  return true;
}
export function delTerm(id) {
  const e = live('ledger').find((x) => x.id === id && x.kind === 'term'); if (!e) return false;
  if (e.outId) upd('ledger', e.outId, { deleted: true });
  upd('ledger', id, { deleted: true }); return true;
}
// واردات الفريق: مجموع ما استلمه كل مشرف (والمدير) من الاشتراكات، الإيصالات تُحتسب باسم المستلم والإلغاءات تطرح
export function staffIncome(ym) {
  const m = new Map();
  const get = (n) => { if (!m.has(n)) m.set(n, { name: n, month: 0, total: 0, n: 0 }); return m.get(n); };
  for (const r of live('receipts')) {
    if (!r.amount) continue;
    const g = get(byName(r) || 'غير معروف'); g.total += r.amount;
    if (ymFromTs(r.at) === ym) { g.month += r.amount; g.n++; }
  }
  for (const u of db.sync.roster || []) if (u && u.display) get(u.display);
  return [...m.values()].sort((a, b) => b.month - a.month || b.total - a.total);
}
export function receiptsOfName(name, ym) { return live('receipts').filter((r) => (byName(r) || 'غير معروف') === name && r.amount && (!ym || ymFromTs(r.at) === ym)).sort((a, b) => b.at - a.at); }
export const termList = () => live('ledger').filter((e) => e.kind === 'term').sort((a, b) => (a.paid ? 1 : 0) - (b.paid ? 1 : 0) || (a.due < b.due ? -1 : 1));
export function addParty(name) { const p = add('parties', { name }); logAct(`قائمة جديدة: ${name}`); return p; }
export const parties = () => live('parties').sort((a, b) => a.createdAt - b.createdAt);
export const ledgerOf = (partyId) => live('ledger').filter((e) => e.partyId === partyId).sort((a, b) => b.at - a.at);
export const partyBalance = (partyId) => ledgerOf(partyId).reduce((t, e) => t + (e.kind === 'owe' ? e.amount : e.kind === 'out' ? -e.amount : 0), 0);
// مجموع الخصومات (مسامحات التسديد): الإجمالي والشهر المحدد
export function discountReport(ym = ymNow()) {
  let total = 0; let month = 0;
  for (const r of live('receipts')) { const d = r.disc || 0; if (!d) continue; const v = r.kind === 'cancel' ? -d : d; total += v; if (ymFromTs(r.at) === ym) month += v; }
  return { total, month };
}
const ymFromTs = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export function monthReport(ym) {
  const receipts = live('receipts').filter((r) => ymFromTs(r.at) === ym);
  const subsIncome = receipts.reduce((t, r) => t + r.amount, 0);
  const byReceiver = {};
  receipts.forEach((r) => { const n = byName(r) || 'غير معروف'; byReceiver[n] = (byReceiver[n] || 0) + r.amount; });
  const led = live('ledger').filter((e) => ymFromTs(e.at) === ym);
  const otherIn = led.filter((e) => e.kind === 'in').reduce((t, e) => t + e.amount, 0);
  const outs = led.filter((e) => e.kind === 'out');
  const out = outs.reduce((t, e) => t + e.amount, 0);
  const outByCat = {};
  outs.forEach((e) => { const c = e.cat || (e.partyId ? parties().find((p) => p.id === e.partyId)?.name : '') || 'أخرى'; outByCat[c] = (outByCat[c] || 0) + e.amount; });
  return { subsIncome, otherIn, income: subsIncome + otherIn, out, net: subsIncome + otherIn - out, byReceiver, outByCat, entries: led.sort((a, b) => b.at - a.at), receipts };
}

export function addDebtEntry({ subId, kind, amount, note, ym, imp }) {
  const d = add('debts', { subId, kind, amount, note: note || '', at: Date.now(), ...(ym ? { ym } : {}), ...(imp ? { imp: true } : {}) });
  const name = ix().sub.get(subId)?.name || '';
  const T = { debt: `تسجيل دين ${fmtMoney(amount)} على ${name}`, payment: `تسديد من الدين ${fmtMoney(amount)} — ${name}`, credit: `طلب المشترك ${name}: له علينا ${fmtMoney(amount)}`, refund: `تسديد للمشترك ${name}: ${fmtMoney(amount)}` };
  logAct(T[kind] || T.debt, subId, 'debt', d.id);
  return d;
}

// تحويل دين من مشترك إلى آخر: مبلغ من الدين المسجّل و/أو أشهر (غير مسددة أو ناقصة أو مسددة).
// لكل بند معرّف تحويل `xid` يربط طرفيه ليمكن إلغاؤه (cancelTransfer) فيرجع الدين إلى صاحبه.
// الدين المسجّل: قيد «تسديد» عند المحوِّل (بلا واردات) وقيد «دين» عند المستلم (يدخل في دينه الإجمالي مباشرة).
// الشهر غير المسدد: قيد دين للمستلم ويصير شهر المحوِّل «محوَّلًا» (sub.xfer[ym]، مربع أزرق كامل).
// الناقص: يُنقل المتبقي دينًا للمستلم ويُغلق شهر المحوِّل بما سُدِّد. المسدد: يُنقل قيد الشهر نفسه إلى المستلم (إن لم يكن له قيد لذلك الشهر).
export function transferDebt({ fromId, toId, amount = 0, months = [] }) {
  const A = ix().sub.get(fromId); const B = ix().sub.get(toId);
  if (!A || !B || fromId === toId) return null;
  const t = Date.now(); const out = { amount: 0, months: 0, skipped: 0 }; const xfer = { ...(A.xfer || {}) };
  const noteB = (ym) => `شهر ${ymLabel(ym)} · محوّل من ${A.name}`;
  if (amount > 0) {
    const a = Math.round(amount); const xid = uid();
    add('debts', { subId: fromId, kind: 'payment', amount: a, note: `تحويل إلى ${B.name}`, at: t, xf: toId, xid });
    add('debts', { subId: toId, kind: 'debt', amount: a, note: `محوّل من ${A.name}`, at: t, xf: fromId, xid });
    out.amount += a;
  }
  for (const ym of months.slice().sort()) {
    const k = monthState(A, ym); const r = rec(fromId, ym); const xid = uid();
    if (k === 'unpaid') {
      const a = monthDue(A, ym); if (!(a > 0)) { out.skipped++; continue; }
      add('debts', { subId: toId, kind: 'debt', amount: a, note: noteB(ym), at: t, xf: fromId, xid, ym });
      xfer[ym] = { id: xid, to: toId, k: 'u', a }; out.amount += a; out.months++;
    } else if (k === 'partial' && r) {
      const a = Math.max(0, (r.due || 0) - (r.paid || 0)); if (!(a > 0)) { out.skipped++; continue; }
      add('debts', { subId: toId, kind: 'debt', amount: a, note: noteB(ym), at: t, xf: fromId, xid, ym });
      xfer[ym] = { id: xid, to: toId, k: 'p', a, due0: r.due }; r.due = r.paid || 0; r.updatedAt = t; out.amount += a; out.months++;
    } else if (k === 'paid' && r) {
      if (rec(toId, ym)) { out.skipped++; continue; }
      const key = `${toId}|${ym}`;
      xfer[ym] = { id: xid, to: toId, k: 'd', rec: { ...r } };
      db.records[key] = { ...r, id: key, subId: toId, ym, xf: fromId, xid, updatedAt: t, deleted: false };
      r.deleted = true; r.updatedAt = t; out.months++;
    } else out.skipped++;
  }
  if (months.length) upd('subscribers', fromId, { xfer });
  const bits = [out.amount > 0 ? fmtMoney(out.amount) : '', out.months ? `${out.months} شهر` : ''].filter(Boolean).join(' و');
  logAct(`تحويل دين (${bits || '—'}) من ${A.name} إلى ${B.name}`, fromId, 'debt');
  logAct(`استلام دين محوّل (${bits || '—'}) من ${A.name}`, toId, 'debt');
  changed();
  return out;
}
// إلغاء تحويل بند واحد (بمعرّفه xid): يرجع الدين أو الشهر إلى صاحبه الأصلي ويُحذف من المستلم
export function cancelTransfer(xid) {
  if (!xid) return false;
  const t = Date.now(); let A = null; let ym0 = '';
  for (const s of allSubs()) { for (const [m, v] of Object.entries(s.xfer || {})) if (v && v.id === xid) { A = s; ym0 = m; } }
  const ents = live('debts').filter((d) => d.xid === xid);
  if (!A && !ents.length) return false;
  ents.forEach((d) => upd('debts', d.id, { deleted: true }));
  let fromName = ''; let toName = '';
  if (A) {
    const v = A.xfer[ym0]; toName = ix().sub.get(v.to)?.name || '';
    if (v.k === 'p') { const r = rec(A.id, ym0); if (r) { r.due = v.due0; r.updatedAt = t; } }
    else if (v.k === 'd') {
      db.records[`${A.id}|${ym0}`] = { ...v.rec, deleted: false, updatedAt: t };
      const rb = db.records[`${v.to}|${ym0}`]; if (rb && !rb.deleted && rb.xid === xid) { rb.deleted = true; rb.updatedAt = t; }
    }
    const nx = { ...A.xfer }; delete nx[ym0]; upd('subscribers', A.id, { xfer: nx });
    fromName = A.name;
  } else {
    const pay = ents.find((d) => d.kind === 'payment'); const rcv = ents.find((d) => d.kind === 'debt');
    fromName = ix().sub.get(pay?.subId)?.name || ''; toName = ix().sub.get(rcv?.subId)?.name || '';
  }
  logAct(`إلغاء تحويل دين من ${fromName} إلى ${toName}${ym0 ? ' (شهر ' + ymLabel(ym0) + ')' : ''}`, A ? A.id : null, 'debt');
  changed();
  return true;
}
export const hasTransfer = (sub) => (!!sub.xfer && Object.keys(sub.xfer).length > 0) || (ix().debtsBySub.get(sub.id) || []).some((d) => d.xid);
export const hasPartial = (sub) => !sub.ampMode && ymRange(sub.startYM || ymNow(), ymNow()).some((m) => monthState(sub, m) === 'partial');

// إلغاء وصل استلام كامل (بالخطأ): يخصم مبالغه من أشهره ويُنشئ وصل إلغاء، ويمكن التراجع عنه
export function voidReceipt(id) {
  const rc = db.receipts.find((r) => r.id === id && !r.deleted);
  if (!rc || rc.kind !== 'pay' || rc.voided) return null;
  const t = Date.now(); const prev = {}; const items = [];
  for (const it of rc.items || []) {
    const k = `${rc.subId}|${it.ym}`; const cur = rec(rc.subId, it.ym); if (!cur || !(it.amount > 0)) continue;
    prev[k] = { ...db.records[k] };
    const paid = Math.max(0, (cur.paid || 0) - it.amount);
    if (paid <= 0) { cur.paid = 0; cur.deleted = true; cur.cx = { by: actor(), at: t }; } else cur.paid = paid;
    if (it.cr) cur.cr = Math.max(0, (cur.cr || 0) - it.cr);
    if (it.dc) cur.dc = Math.max(0, (cur.dc || 0) - it.dc);
    cur.updatedAt = t; items.push({ ym: it.ym, amount: -it.amount });
  }
  rc.voided = true; rc.updatedAt = t;
  const c = add('receipts', { subId: rc.subId, kind: 'cancel', amount: -rc.amount, items, at: t, ref: rc.id, ...(rc.credit ? { credit: rc.credit } : {}), ...(rc.disc ? { disc: rc.disc } : {}) });
  prev.__receipt = c.id; prev.__void = rc.id;
  logAct(`إلغاء وصل استلام ${fmtMoney(rc.amount)} — ${ix().sub.get(rc.subId)?.name || ''}`, rc.subId, 'cancel', c.id);
  changed();
  return prev;
}

// الأنواع الجاهزة للأمبير + كل ما كُتب عند المشتركين (قائمة مفتوحة تتسع تلقائيًا)
export const AMP_TYPES = ['ذهبي', 'عادي', 'مقطوع'];
export function ampTypes() {
  const set = new Set(AMP_TYPES);
  for (const s of ix().sub.values()) if (s.ampType) set.add(s.ampType);
  return [...set];
}

export function removeEntity(kind, id) {
  const stamp2 = (k, pred) => db[k].forEach((x) => { if (!x.deleted && pred(x)) { x.deleted = true; x.updatedAt = Date.now(); } });
  const I = ix();
  if (kind === 'generators') {
    const phases = new Set((I.phasesByGen.get(id) || []).map((p) => p.id));
    const cabs = new Set([...phases].flatMap((p) => (I.cabsByPhase.get(p) || []).map((c) => c.id)));
    const conns = new Set([...cabs].flatMap((c) => (I.connsByCab.get(c) || []).map((x) => x.id)));
    stamp2('subscribers', (s) => conns.has(s.connectionId));
    stamp2('connections', (c) => cabs.has(c.cabinetId));
    stamp2('cabinets', (c) => phases.has(c.phaseId));
    stamp2('phases', (p) => p.generatorId === id);
  } else if (kind === 'cabinets') {
    const conns = new Set((I.connsByCab.get(id) || []).map((x) => x.id));
    stamp2('subscribers', (s) => conns.has(s.connectionId));
    stamp2('connections', (c) => c.cabinetId === id);
  } else if (kind === 'connections') {
    stamp2('subscribers', (s) => s.connectionId === id);
  }
  stamp2(kind, (x) => x.id === id);
  changed();
}
// نقل مشترك إلى كابينة/جوزة أخرى (أو خارج الكابينات). إن وُجدت جوزة بنفس الرقم في الكابينة الجديدة صار شريكًا عليها، وإلا تُنشأ جوزة جديدة.
export function moveSubscriber(subId, cabinetId, no) {
  const I = ix(); const sub = I.sub.get(subId); const cab = I.cab.get(cabinetId); if (!sub || !cab) return null;
  const oldConn = I.conn.get(sub.connectionId); const rest = subsOfConn(sub.connectionId).filter((x) => x.id !== subId);
  const target = no ? connsOf(cabinetId).find((c) => c.no === no) : null;
  if (target && target.id === sub.connectionId) return target;
  let conn = target;
  if (!conn && oldConn && oldConn.cabinetId === cabinetId && !rest.length) { upd('connections', oldConn.id, { no }); conn = oldConn; } // تغيير رقم الجوزة فقط
  else if (!conn) conn = add('connections', { cabinetId, no: no || nextNo(cab.phaseId), state: 'ok' });
  if (conn.id !== sub.connectionId) {
    upd('subscribers', subId, { connectionId: conn.id });
    if (oldConn && !rest.length) upd('connections', oldConn.id, { deleted: true }); // الجوزة القديمة صارت فارغة
  }
  logAct(`نقل مشترك: ${sub.name} إلى ${pathText(ix().sub.get(subId))} (جوزة ${conn.no})`, subId, 'sub');
  return conn;
}

export function removeSubscriber(id) {
  const s = ix().sub.get(id);
  if (!s) return;
  const siblings = subsOfConn(s.connectionId).filter((x) => x.id !== id);
  upd('subscribers', id, { deleted: true });
  if (!siblings.length) upd('connections', s.connectionId, { deleted: true });
  logAct(`حذف مشترك: ${s.name}`, id, 'sub');
}

/* ───────── النسخ الاحتياطي ───────── */
export const exportJSON = () => JSON.stringify({ ...db, sync: undefined, exportedAt: Date.now() }, null, 1);
export function importJSON(text) {
  const d = JSON.parse(text);
  if (!d || typeof d !== 'object' || !Array.isArray(d.generators) || !Array.isArray(d.subscribers)) throw new Error('ملف غير صالح');
  const keep = db.sync;
  db = migrate(d);
  db.sync = { cfg: keep.cfg, pushed: {}, lastPull: keep.lastPull };
  db.settingsAt = Date.now();
  db.settings.onboarded = true;
  logAct('استيراد نسخة احتياطية');
  changed();
}
/* ───────── استيراد نصي سريع ───────── */
// سطر مثل:  26 محمود الكعبي 6
export function parseQuick(text) {
  const rows = [];
  const bad = [];
  for (const line0 of String(text || '').split(/\r?\n/)) {
    const line = normDigits(line0).replace(/[|\t;,]+/g, ' ').trim();
    if (!line) continue;
    const m = line.match(/^(\d+)\s+(.+?)\s+(\d+(?:\.\d+)?)\s*(?:A|a|أمبير|امبير)?$/);
    if (m && m[2].replace(/[\d\s]/g, '').length >= 2) rows.push({ no: parseInt(m[1], 10), name: m[2].trim(), amps: parseFloat(m[3]) });
    else bad.push(line0.trim());
  }
  return { rows, bad };
}
export function importRows(cabinetId, rows, startYM) {
  const byNo = new Map(connsOf(cabinetId).map((c) => [c.no, c]));
  let n = 0;
  for (const r of rows) {
    const conn = byNo.get(r.no);
    const sub = addSubscriber({ name: r.name, amps: r.amps, cabinetId, connectionId: conn?.id, no: r.no, startYM });
    if (!conn) { const c = ix().conn.get(sub.connectionId); byNo.set(r.no, c); }
    n++;
  }
  logAct(`استيراد سريع: ${n} مشترك`);
  return n;
}

/* ───────── بيانات تجريبية ───────── */
export function seedDemo() {
  if (db.generators.length) return;
  const today = new Date();
  const now = today.getTime();
  const ago = k => ymAdd(ymNow(), -k);
  function date(k, i) {
    const day = 1 + (i * 17 + k * 3) % (k ? 27 : today.getDate());
    return Math.min(now - 1000 - 1000 * i, new Date(today.getFullYear(), today.getMonth()-k, day, 9 + i%10, (i*23)%60).getTime());
  }
  const team = ['حسن علي', 'طه علي', 'ali'].map((display, i) => ({
    id: 'local-' + i, display, username: ['hassan', 'taha', 'ali'][i],
    active: true, role: i ? 'supervisor' : 'manager', icon: [4, 1, 3][i]
  }));
  db.sync.roster = team;
  setSyncCfg({ user: team[0] });
  db.sync.ready = true;
  Object.assign(db.settings,{ onboarded:true, uid:team[0].id, watch:false, autoPrint:false });
  for (const u of team) add('profiles',{id:u.id,name:u.display,role:u.role,icon:u.icon});
  for (let k=11; k>=0; k--) setPrice(ago(k), [8000,8500,9000,10000,10000,9500,8500,8000,7500,7000,7000,7500][k]);
  const cabs = ['واحد','اثنين','ثلاثة'].flatMap((num,g) => {
    const gen = addGenerator({name:'مولد رقم '+num});
    return phasesOf(gen.id).flatMap((phase,p) => [0,1].map(j => addCabinet({
      phaseId:phase.id, name:'كابينة '+['السوق','النخيل','المدرسة','الجامع','الحديقة','الجسر'][(2*p+j+g)%6]
    })));
  });
  const first = 'أحمد حيدر مرتضى عمر ياسر علي حسين سيف زيد يوسف قاسم مهند مصطفى ليث كرار عباس بلال كاظم خالد يونس فاضل سعد نورالدين أنس حسام نزار يحيى مروان رائد سالم هاشم زكريا باسم رعد فهد صلاح جاسم عمار حسن سجاد أمجد محمود هادي حازم عامر صفاء مازن وسام ميثم أيمن'.split(' ');
  const family = 'العبيدي السامرائي التميمي الجنابي العزاوي الجبوري الشمري الكبيسي الربيعي اللامي الساعدي الدليمي الزبيدي الموسوي الطائي الراوي الحمداني البصري الكرخي الخفاجي الحيالي المالكي الكعبي البدري العاني'.split(' ');
  const subs = [];
  for (let i=0; i<100; i++) {
    const j = (i*23)%50, father = (j + (i<50 ? 7 : 29))%50;
    const name = [first[j],first[father],first[(j+17)%50],family[(i*7+Math.floor(i/50)*3)%25]].join(' ');
    const s = addSubscriber({ name, phone:'077'+(i%2)+String(1000000+(i*847981+136829)%9000000),
      cabinetId:cabs[(i%3)*6+Math.floor(i/3)%6].id, no:1+Math.floor(i/18)*2+Math.floor(i/3)%2,
      startYM:ago(11), amps:[5,3,4,6,8,2,4,5,3,7,4][i%11], ampType:i%8?'عادي':'ذهبي' });
    s.photo = i;
    s.createdAt = new Date(today.getFullYear(),today.getMonth()-11,1).getTime();
    subs.push(s);
  }
  // Use the same billing and receipt code paths as manual payments.
  db.log = [];
  function stampHistory(item,at,u) {
    const data={ at,updatedAt:at,by:u.display,byId:u.id };
    Object.assign(item,data,{createdAt:at,createdBy:u.display});
    Object.assign(db.log[0],data);
  }
  for (let k=11;k>=0;k--) {
    const ym=ago(k);
    for (const [i,s] of subs.entries()) {
      const group=(i*7+Math.floor(i/10)*3)%10;
      if ((k===0 && group>=7) || (k===1 && group===9) || (k===2 && group===9 && Math.floor(i/10)%2)) continue;
      const due = dueOf(s,ym);
      const partial = k===0 && group===6;
      const discount = !partial && (i+k)%17===0 ? 1000 : 0;
      const amount = partial ? Math.floor(due/2000)*1000 : due-discount;
      const {receipt} = payAmount(s.id,[ym],amount,false,discount);
      const at=date(k,i), u=team[(i+k)%3];
      stampHistory(receipt,at,u);
      Object.assign(rec(s.id,ym),{at,updatedAt:at,by:u.display,byId:u.id});
    }
    ['وقود','زيت المحرك','صيانة','اشتراك محل'].forEach((cat,i)=>{
      const at=date(k,4+i);
      stampHistory(addLedger({kind:i===3?'in':'out',cat,amount:[680000,85000,125000,95000][i]+5000*k,at}),at,team[0]);
    });
  }
  for (let i=0;i<100;i+=7) {
    const subId=subs[i].id, credit=i%5===0;
    stampHistory(addDebtEntry({subId,kind:credit?'credit':'debt',amount:15000+5000*(i%9),note:credit?'دفعة مقدّمة':'أجور تمديد'}),date(1,i),team[i%3]);
    if (!credit && i%2===0) stampHistory(addDebtEntry({subId,kind:'payment',amount:10000,note:'دفعة من الحساب'}),date(0,i),team[0]);
  }
  ['مراجعة الأمبيرات بداية الشهر','تبديل السلك عند المدخل','فحص الجوزة بعد الصيانة','إضافة خط للمحل','مراجعة الدفعة المتبقية','متابعة طلب التعلية'].forEach((text,i)=>{
    const s=subs[11*i+2];
    add('notes',{type:['visit','broken','float'][i%3],text,subId:s.id,connId:s.connectionId,done:i===2,createdAt:date(0,i)});
  });
  ['تم فحص كابينات السوق','اكتملت جولة الجباية'].forEach((body,i)=>{
    const u=team[i+1];
    add('chat',{from:u.id,fromName:u.display,to:myId(),body,at:now-3600000*(i+1)});
  });
  db.log.sort((a,b)=>b.at-a.at);
  changed();
}
// نسخة احتياطية للطوارئ فقط (تُصدَّر ولا تُستعاد من التطبيق أبدًا): بيانات الحساب دون الدردشة والملفات الشخصية ودون أي مفاتيح جلسة
export function backupData() {
  const out = { app: 'hesabat-almolada', format: 1, exportedAt: new Date().toISOString(), by: actor(), data: {} };
  for (const k of ['generators', 'phases', 'cabinets', 'connections', 'subscribers', 'debts', 'notes', 'receipts', 'ledger', 'parties', 'prices', 'log']) out.data[k] = db[k];
  out.data.records = db.records;
  out.data.settings = { pricePerAmp: db.settings.pricePerAmp };
  return out;
}

// ───── استيراد نسخة احتياطية (تستبدل بيانات الحساب كلها) ─────
const BK_KINDS = ['generators', 'phases', 'cabinets', 'connections', 'subscribers', 'debts', 'notes', 'receipts', 'ledger', 'parties', 'prices'];
const BK_LABELS = { generators: 'مولدات', phases: 'فيزات', cabinets: 'كابينات', connections: 'جوزات', subscribers: 'مشتركون', debts: 'قيود ديون', notes: 'ملاحظات', receipts: 'وصولات', ledger: 'حركات واردات/صادرات', parties: 'قوائم جهات' };
// فحص ملف النسخة: يرجع { ok, err, meta } دون أي تغيير
export function inspectBackup(obj) {
  if (!obj || typeof obj !== 'object' || obj.app !== 'hesabat-almolada' || !obj.data || typeof obj.data !== 'object') return { ok: false, err: 'هذا الملف ليس نسخة احتياطية من التطبيق' };
  const d = obj.data;
  for (const k of BK_KINDS) if (d[k] !== undefined && !Array.isArray(d[k])) return { ok: false, err: 'بنية الملف تالفة (' + k + ')' };
  if (d.records !== undefined && (typeof d.records !== 'object' || Array.isArray(d.records))) return { ok: false, err: 'بنية الملف تالفة (records)' };
  const sum = (src) => {
    const live = (a) => (a || []).filter((x) => !x.deleted).length;
    const recs = Object.values(src.records || {}).filter((r) => !r.deleted);
    const lastTs = Math.max(0, ...BK_KINDS.flatMap((k) => (src[k] || []).map((x) => x.updatedAt || 0)), ...recs.map((r) => r.updatedAt || 0));
    return { counts: Object.fromEntries(BK_KINDS.map((k) => [k, live(src[k])])), months: recs.length, last: lastTs };
  };
  return { ok: true, meta: { exportedAt: obj.exportedAt || '', by: obj.by || '', ...sum(d) }, cur: sum(db) };
}
export const BACKUP_LABELS = BK_LABELS;
// يستبدل بيانات الحساب بما في النسخة. عبر المزامنة: كل سجل في النسخة يأخذ ختمًا جديدًا فيغلب نسخة الخادم،
// وما ليس في النسخة يُحذف حذفًا ناعمًا (يُرفع كذلك). تُؤخذ نسخة من الحالي قبل الاستبدال لتُصدَّر عند الطلب.
export function importBackup(obj) {
  const chk = inspectBackup(obj); if (!chk.ok) return chk;
  const d = obj.data; const t = Date.now(); const by = actor(); const byId = actorId();
  const before = JSON.stringify(backupData());
  for (const k of BK_KINDS) {
    const src = new Map((d[k] || []).filter((x) => x && x.id).map((x) => [x.id, x]));
    for (const o of db[k]) if (!src.has(o.id) && !o.deleted) { o.deleted = true; o.updatedAt = t; o.by = by; o.byId = byId; }
    const have = new Map(db[k].map((o, i) => [o.id, i]));
    for (const [id, x] of src) {
      const rec = { ...x, updatedAt: t };
      if (have.has(id)) db[k][have.get(id)] = rec; else db[k].push(rec);
    }
  }
  const srcR = d.records || {};
  for (const [key, r] of Object.entries(db.records)) if (!(key in srcR) && !r.deleted) { r.deleted = true; r.updatedAt = t; }
  for (const [key, r] of Object.entries(srcR)) db.records[key] = { ...r, id: key, updatedAt: t };
  if (d.settings && typeof d.settings.pricePerAmp === 'number') { db.settings.pricePerAmp = d.settings.pricePerAmp; db.settingsAt = t; }
  logAct('استيراد نسخة احتياطية' + (obj.exportedAt ? ' (' + String(obj.exportedAt).slice(0, 10) + ')' : ''));
  changed();
  return { ok: true, before };
}

export { parseNum };


/* ───────── خطّاف المزامنة ───────── */
export const syncState = () => db.sync;
const tsOf = (x) => x.updatedAt ?? x.at ?? 0;
export function dirtyItems(limit = 400) {
  const out = []; const P = db.sync.pushed;
  const consider = (kind, x) => {
    const key = `${kind}|${x.id}`; const ts = tsOf(x);
    if (!(key in P) || ts > P[key]) out.push({ kind, id: x.id, ts, data: x, key });
  };
  for (const k of SYNC_KINDS) {
    if (k === 'records') Object.values(db.records).forEach((x) => consider(k, x));
    else db[k].forEach((x) => consider(k, x));
    if (out.length >= limit) break;
  }
  if (db.settingsAt) {
    const x = { id: 'shared', pricePerAmp: db.settings.pricePerAmp, updatedAt: db.settingsAt };
    consider('settings', x);
  }
  return out.slice(0, limit);
}
export function markPushed(items) { items.forEach((i) => { db.sync.pushed[i.key] = i.ts; }); scheduleSave(); }
export function setSyncCfg(cfg) { db.sync.cfg = cfg; if (cfg && cfg.user && cfg.user.display) db.settings.user = cfg.user.display; if (!cfg) { db.sync.pushed = {}; db.sync.lastPull = ''; } changed(); }
// ───── جيل البيانات ─────
export const epochOf = () => db.sync.epoch || 0;
export function setEpoch(e) { db.sync.epoch = e; scheduleSave(); }
// «اكتمل أول سحب من السحابة بعد الدخول»: قبلها لا يُعرض شيء ولا يُرفع شيء
export const syncReady = () => !!db.sync.ready;
export function setSyncReady(v) { if (!!db.sync.ready === !!v) return; db.sync.ready = !!v; changed(); }
// مسح كل بيانات الحساب من هذا الجهاز (تبقى إعدادات الجهاز فقط: المظهر والصوت...). لا استرداد محلي أبدًا:
// ما يعود إلا بالسحب من السحابة، وبهذا لا تعود بيانات قديمة ولا تُرفع إلى الخادم.
export function wipeAll() {
  for (const k of SYNC_KINDS) { if (k === 'records') db.records = {}; else db[k] = []; }
  db.unread = 0; db.settingsAt = 0; db.settings.pricePerAmp = 0;
  db.sync = { cfg: db.sync.cfg, pushed: {}, lastPull: '', epoch: 0, ready: false, roster: null };
  changed();
}
// أعضاء الفريق من الخادم (المصدر الموثوق لمن يظهر في «المزيد» والدردشة)
export const roster = () => db.sync.roster || null;
export function setRoster(list) {
  const now = Date.now();
  // ago = ثوانٍ منذ آخر ظهور بحسب ساعة الخادم (فلا يتأثر بساعة الهاتف)؛ نقرّب الوقت لأقرب دقيقة كي لا يتغيّر الرسم كل مرة
  const next = list ? list.map((u) => { const r = { id: u.id, display: u.display, role: u.role, active: u.active !== false }; if (typeof u.ago === 'number') { r.seen = Math.floor((now - u.ago * 1000) / 60000) * 60000; r.act = u.ago < 100; } else if (u.ago === null) r.never = true; return r; }) : null;
  if (JSON.stringify(next) === JSON.stringify(db.sync.roster || null)) return false;
  db.sync.roster = next; changed('remote'); return true;
}
// عدد التغييرات التي لم تُرفع بعد (لإظهار حالة «بانتظار الرفع» دون اتصال)
export const pendingCount = () => (db && db.sync && db.sync.ready ? dirtyItems(100000).length : 0);

/* ───── الملفات الشخصية والدردشة ───── */
export const myId = () => db.settings.uid || '';
export const profiles = () => live('profiles');
// أيقونة ثابتة لمشرف جديد: الأقل استعمالًا بين أيقونات الفريق (تُحفظ في ملفه الشخصي فتتطابق على كل الأجهزة)
export function assignIcon(id, name, accounts = []) {
  const cur = db.profiles.find((p) => p.id === id);
  if (cur && Number.isInteger(cur.icon)) return cur.icon;
  const seen = new Map(); for (const a of [...accounts, ...db.profiles.filter((p) => !p.deleted)]) if (a.id !== id) seen.set(a.id, { ...(seen.get(a.id) || {}), ...a }); // الملف الشخصي (بأيقونته المحفوظة) يغلب بيانات القائمة
  const icon = leastUsedIcon([...seen.values()]);
  if (cur) { Object.assign(cur, { icon, deleted: false }); stamp(cur); changed(); } else add('profiles', { id, name, role: 'supervisor', avatar: '', icon });
  return icon;
}
export function upsertProfile({ id, name, role, avatar }) {
  const cur = db.profiles.find((p) => p.id === id);
  const patch = { name, role, deleted: false }; if (avatar !== undefined) patch.avatar = avatar;
  if (cur) {
    if (cur.name === name && cur.role === role && (avatar === undefined || cur.avatar === avatar) && !cur.deleted) return cur;
    Object.assign(cur, patch); stamp(cur); changed(); return cur;
  }
  const p = add('profiles', { id, avatar: avatar || '', ...patch });
  return p;
}
const readKey = 'gl.chatRead';
const readMap = () => { try { return JSON.parse(localStorage.getItem(readKey) || '{}'); } catch (e) { return {}; } };
export function chatWith(otherId) {
  const me = myId();
  return live('chat').filter((m) => (m.from === me && m.to === otherId) || (m.from === otherId && m.to === me)).sort((a, b) => a.at - b.at);
}
export const chatUnreadFrom = (otherId) => { const r = readMap()[otherId] || 0; return live('chat').filter((m) => m.from === otherId && m.to === myId() && m.at > r).length; };
export const chatUnread = () => { const me = myId(); const r = readMap(); return live('chat').filter((m) => m.to === me && m.at > (r[m.from] || 0)).length; };
export function chatMarkRead(otherId) { const r = readMap(); r[otherId] = Date.now() + 1; try { localStorage.setItem(readKey, JSON.stringify(r)); } catch (e) { /* لا شيء */ } }
export function sendChat(toId, body, req) {
  const rec = { from: myId(), fromName: actor(), to: toId, body: String(body).slice(0, 2000), at: Date.now() };
  if (req) rec.req = req; // رسالة «طلب» خاصة: { type: 'delsub', subId, subName, status: 'pending' | 'done' | 'rejected' }
  return add('chat', rec);
}
export const managerProfile = () => profiles().find((p) => p.role === 'manager');
export const chatMsg = (id) => live('chat').find((m) => m.id === id);
// طلبات حذف المشتركين (يرسلها المشرف للمدير عبر الدردشة)
export const pendingDelReq = (subId) => live('chat').find((m) => m.req && m.req.type === 'delsub' && m.req.subId === subId && m.req.status === 'pending');
export function setReq(id, patch) {
  const m = chatMsg(id); if (!m || !m.req) return null;
  return upd('chat', id, { req: { ...m.req, ...patch, at: Date.now(), by: actor() } });
}

export function setLastPull(c) { db.sync.lastPull = c; scheduleSave(); }
export const unread = () => db.unread || 0;
export function addUnread(k) { db.unread = (db.unread || 0) + k; scheduleSave(); listeners.forEach((f) => f('remote')); }
export function clearUnread() { if (db.unread) { db.unread = 0; scheduleSave(); } }
export function applyRemote(items, { notify = false } = {}) {
  let n = 0; const fresh = []; const chat = [];
  const me = actor(); const myId = db.settings.uid || '';
  for (const { kind, data } of items) {
    if (!data || !data.id) continue;
    const ts = tsOf(data);
    db.sync.pushed[`${kind}|${data.id}`] = ts;
    if (kind === 'settings') {
      if (ts > (db.settingsAt || 0)) { db.settings.pricePerAmp = data.pricePerAmp; db.settingsAt = ts; n++; }
    } else if (kind === 'records') {
      const cur = db.records[data.id];
      if (!cur || ts > tsOf(cur)) { db.records[data.id] = data; n++; }
    } else if (SYNC_KINDS.includes(kind)) {
      const arr = db[kind]; const i = arr.findIndex((x) => x.id === data.id);
      if (i < 0) { arr.push(data); n++; if (notify && kind === 'log' && data.by && data.by !== me) fresh.push(data); if (notify && kind === 'chat' && myId && data.to === myId && data.from !== myId) chat.push(data); } else if (ts > tsOf(arr[i])) { arr[i] = data; n++; }
    }
  }
  if (n) {
    db.log.sort((a, b) => b.at - a.at);
    if (db.log.length > 400) db.log.length = 400;
    changed('remote');
  } else scheduleSave();
  return { n, fresh, chat };
}
