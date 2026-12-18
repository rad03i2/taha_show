// صلاحيات المشرف. المدير يملك كل شيء. كل صلاحية مفعّلة تلقائيًا للمشرف الجديد، ويستطيع المدير إيقاف ما يشاء.
export const PERMS = [
  { k: 'pay', t: 'تسجيل التسديد وإلغاؤه', d: 'استلام الدفعات وإلغاء تسديد الأشهر' },
  { k: 'subs', t: 'المشتركون والهيكل', d: 'إضافة وتعديل وحذف المشتركين والجوزات والكابينات والمولدات' },
  { k: 'debts', t: 'الديون', d: 'تسجيل الديون وتسديدها' },
  { k: 'notes', t: 'الملاحظات', d: 'إضافة الملاحظات وإنهاؤها وحذفها' },
  { k: 'books', t: 'الواردات والصادرات', d: 'شاشة «حساباتي» وقوائم الجهات وتقرير الشهر' },
  { k: 'data', t: 'النسخ الاحتياطي والاستيراد', d: 'تصدير نسخة احتياطية والبيانات التجريبية' },
];

// الإجراء (data-act) ← الصلاحية المطلوبة. العناصر المقابلة تُخفى من الواجهة ويُمنع تنفيذها.
export const ACT = {
  'quick-pay': 'pay', pay: 'pay', 'pay-pick': 'pay',
  'add-sub': 'subs', 'import-sub': 'subs', 'phone-edit': 'subs', 'debt-transfer': 'debts', 'xfer-cancel': 'debts', 'import-edit': 'subs', 'add-partner': 'subs', 'edit-sub': 'subs', 'sub-menu': 'subs', 'toggle-active': 'subs', 'pause-open': 'subs', 'del-sub': 'mgr', 'req-del-sub': 'subs', 'req-confirm': 'mgr', 'req-reject': 'mgr',
  'add-gen': 'subs', 'gen-menu': 'subs', 'edit-gen': 'subs', 'edit-phases': 'subs', 'add-phase': 'subs', 'del-gen': 'subs',
  'add-cab': 'subs', 'cab-menu': 'subs', 'edit-cab': 'subs', 'del-cab': 'subs', 'conn-menu': 'subs', 'del-conn': 'subs',
  'add-debt': 'debts', 'pay-debt': 'debts', 'add-credit': 'debts', 'pay-credit': 'debts', 'debt-edit': 'debts', 'debt-del': 'debts', 'void-receipt': 'pay',
  'tbl-pay': 'pay', 'tbl-partial': 'pay', 'tbl-cancel': 'pay',
  'add-note': 'notes', 'add-special': 'notes', 'note-done': 'notes', 'note-del': 'notes',
  'ledger-add': 'books', 'term-pay': 'books', 'term-unpay': 'books', 'term-del': 'books', 'staff-open': 'books', 'ledger-del': 'books', 'party-add': 'books', 'party-del': 'books',
  export: 'data', 'export-backup': 'data', 'import-file': 'data', 'import-backup': 'mgr', 'import-backup-go': 'mgr', 'seed-demo': 'data',
};
// النموذج (data-form) ← الصلاحية
export const FORM = { pay: 'pay', sub: 'subs', impsub: 'subs', xfer: 'debts', phone: 'subs', gen: 'subs', phases: 'subs', addphase: 'subs', cab: 'subs', conn: 'subs', import: 'subs', debt: 'debts', 'debt-edit': 'debts', note: 'notes', special: 'notes', move: 'subs', ledger: 'books', party: 'books' };
// المسار ← الصلاحية
export const ROUTE = { books: 'books', incomes: 'books', expenses: 'books', party: 'books', import: 'subs' };
// نوع السجل المتزامن ← الصلاحية (نفس الجدول في schema.sql)
export const KIND = { records: 'pay', receipts: 'pay', subscribers: 'subs', connections: 'subs', cabinets: 'subs', phases: 'subs', generators: 'subs', debts: 'debts', notes: 'notes', ledger: 'books', parties: 'books' };
