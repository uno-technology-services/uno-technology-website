/* Uno Smart Stock Bar v1: one reading of a product's stock, shared by the till and the ERP screens.

   The bar is only worth drawing if its numbers are the product's own. The reading comes from the item's
   reorder point (min_qty) and its shelf top (max_qty). There is no constant anywhere: a product with
   min_qty = 3 reads differently from one with min_qty = 300.

   A proportion needs both numbers. With a reorder point but no shelf top there is nothing honest to
   measure the fill against, so the reading keeps its warning state and drops the ratio: no percentage,
   no tick, no refill suggestion. That is the min-only state below, and it is deliberately different from
   the no-bounds state, which is a product with no reorder point at all.

   When both numbers are there, the fill spans 0..max rather than min..max. A bar that starts at the
   reorder point cannot tell "sitting exactly on the reorder point" from "empty", and that is the one
   distinction the red state exists to make. So the track is the shelf and the reorder point is a tick. */
(function (global) {
  'use strict';

  var R = { out: 0, crit: 0.5, low: 1, watch: 1.5 };   /* band edges, as multiples of the reorder point */

  /* Both limits have to be the product's own, and a shelf top at or below the reorder point is not a
     shelf: it cannot hold a restock, so it is treated as missing rather than drawn as a full bar. */
  function bounds(min, max) {
    var m = Number(min) || 0, t = Number(max) || 0;
    return { min: m > 0 ? m : 0, max: (m > 0 && t > m) ? t : 0 };
  }

  function of(qty, min, max) {
    var q = Number(qty) || 0, b = bounds(min, max), m = b.min, t = b.max;
    if (!m) {
      return { state: 'none', pct: null, minPct: null, qty: q, min: 0, max: 0,
               hasMin: false, hasMax: false, hasBounds: false, reorder: 0 };
    }
    var state;
    if (q <= 0) state = 'out';
    else if (q < m * R.crit) state = 'crit';
    else if (q < m * R.low) state = 'low';
    else if (q < m * R.watch) state = 'watch';
    else state = 'ok';
    /* reorder point set, shelf top not: the warning state stands, the ratio does not */
    if (!t) {
      return { state: state, pct: null, minPct: null, qty: q, min: m, max: 0,
               hasMin: true, hasMax: false, hasBounds: false, reorder: 0 };
    }
    var pct = Math.max(0, Math.min(100, (q / t) * 100));
    var minPct = Math.max(0, Math.min(100, (m / t) * 100));
    /* what to buy: back to the top of the shelf, never less than one unit */
    var reorder = Math.max(1, Math.ceil(t - q));
    return { state: state, pct: pct, minPct: minPct, qty: q, min: m, max: t,
             hasMin: true, hasMax: true, hasBounds: true, reorder: reorder };
  }

  var WORD = {
    ok: ['متوفر', 'Healthy'], watch: ['قرب حد الطلب', 'Near reorder'],
    low: ['مخزون منخفض', 'Low'], crit: ['حد حرج', 'Critical'], out: ['نفد', 'Out of stock'],
    none: ['بدون حدود', 'No thresholds']
  };
  function word(state, en) { var w = WORD[state] || WORD.none; return en ? w[1] : w[0]; }

  /* The bar itself. --ssb-p is the fill and --ssb-min the reorder tick; both are set only when the
     product has both limits, so the paint never guesses a scale.
     No reorder point: an empty hatched track, which reads as "we do not know", not as zero.
     Reorder point without a shelf top: a plain state-coloured rail with no fill and no tick - the
     colour still warns, and nothing on screen claims a percentage the catalogue cannot support. */
  function bar(qty, min, max, cls) {
    var s = of(qty, min, max);
    var kind = s.hasBounds ? '' : (s.hasMin ? ' is-minonly' : ' is-none');
    var style = s.hasBounds ? ' style="--ssb-p:' + s.pct.toFixed(1) + '%;--ssb-min:' + s.minPct.toFixed(1) + '%"' : '';
    return '<span class="ssb' + (cls ? ' ' + cls : '') + kind + '" data-state="' + s.state + '" aria-hidden="true"'
      + style + '><i class="ssb-fill"></i><i class="ssb-tick"></i></span>';
  }

  var api = { of: of, bar: bar, word: word, bounds: bounds };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.UnoStock = api;
})(typeof window !== 'undefined' ? window : this);
