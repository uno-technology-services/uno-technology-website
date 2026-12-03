/* Uno Smart Stock Bar v1: one reading of a product's stock, shared by the till and the ERP screens.

   The bar is only worth drawing if its numbers are the product's own. Everything here is derived from
   the item's reorder point (min_qty) and, when the catalog carries one, its top level. There is no
   constant anywhere: a product with min_qty = 3 reads differently from one with min_qty = 300, and a
   product with no reorder point at all gets the explicit no-bounds state instead of a made-up ratio.

   The fill spans 0..max, not min..max, on purpose. A bar that starts at the reorder point cannot tell
   "sitting exactly on the reorder point" from "empty", and that is the one distinction the red state
   exists to make. So the track is the shelf and the reorder point is a tick on it. */
(function (global) {
  'use strict';

  var R = { out: 0, crit: 0.5, low: 1, watch: 1.5 };   /* band edges, as multiples of the reorder point */

  /* max is optional in the catalog; when it is missing the shelf is taken as twice the reorder point,
     which is the same reading the ERP books page already uses. */
  function top(qty, min, max) {
    if (Number(max) > 0) return Number(max);
    if (Number(min) > 0) return Number(min) * 2;
    return 0;
  }

  function of(qty, min, max) {
    var q = Number(qty) || 0, m = Number(min) || 0, t = top(q, m, max);
    if (!(m > 0)) return { state: 'none', pct: 0, qty: q, min: 0, max: 0, hasBounds: false, reorder: 0 };
    var state;
    if (q <= 0) state = 'out';
    else if (q < m * R.crit) state = 'crit';
    else if (q < m * R.low) state = 'low';
    else if (q < m * R.watch) state = 'watch';
    else state = 'ok';
    var pct = t > 0 ? Math.max(0, Math.min(100, (q / t) * 100)) : 0;
    var minPct = t > 0 ? Math.max(0, Math.min(100, (m / t) * 100)) : 0;
    /* what to buy: back to the top of the shelf, never less than one unit */
    var reorder = Math.max(1, Math.ceil(t - q));
    return { state: state, pct: pct, minPct: minPct, qty: q, min: m, max: t, hasBounds: true, reorder: reorder };
  }

  var WORD = {
    ok: ['متوفر', 'Healthy'], watch: ['قرب حد الطلب', 'Near reorder'],
    low: ['مخزون منخفض', 'Low'], crit: ['حد حرج', 'Critical'], out: ['نفد', 'Out of stock'],
    none: ['بدون حدود', 'No thresholds']
  };
  function word(state, en) { var w = WORD[state] || WORD.none; return en ? w[1] : w[0]; }

  /* the bar itself. --ssb-p is the fill, --ssb-min the reorder tick; both come from of() so the paint
     never guesses. No bounds: an empty track and no tick, which reads as "we do not know", not as zero. */
  function bar(qty, min, max, cls) {
    var s = of(qty, min, max);
    var style = '--ssb-p:' + s.pct.toFixed(1) + '%' + (s.hasBounds ? ';--ssb-min:' + s.minPct.toFixed(1) + '%' : '');
    return '<span class="ssb' + (cls ? ' ' + cls : '') + '" data-state="' + s.state + '" aria-hidden="true"'
      + ' style="' + style + '"><i class="ssb-fill"></i><i class="ssb-tick"></i></span>';
  }

  var api = { of: of, bar: bar, word: word, top: top };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.UnoStock = api;
})(typeof window !== 'undefined' ? window : this);
