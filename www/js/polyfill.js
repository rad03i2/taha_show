// ترقيعات لـ WebView القديم (بعض التابلتات لا يتحدّث نظامها): تُحمَّل قبل أي كود آخر
(function () {
  var C = window.CanvasRenderingContext2D;
  if (C && !C.prototype.roundRect) {
    // مستطيل بزوايا مدوّرة (Chrome 99+). بدونه كان الجدول والوصولات ترسم فارغة
    C.prototype.roundRect = function (x, y, w, h, r) {
      var rr = Array.isArray(r) ? r[0] : r; rr = Math.max(0, Math.min(+rr || 0, Math.abs(w) / 2, Math.abs(h) / 2));
      this.moveTo(x + rr, y);
      this.arcTo(x + w, y, x + w, y + h, rr); this.arcTo(x + w, y + h, x, y + h, rr);
      this.arcTo(x, y + h, x, y, rr); this.arcTo(x, y, x + w, y, rr);
      this.closePath();
    };
  }
  // رقم إصدار WebView للتشخيص
  var m = /Chrome\/(\d+)/.exec(navigator.userAgent || ''); window.__wv = m ? +m[1] : 0;
  if (window.__wv && window.__wv < 87) document.documentElement.classList.add('old-wv');
})();
