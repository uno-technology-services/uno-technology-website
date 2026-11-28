/* Uno barcode encoders: Code128 (set B) and EAN-13. Pure JS, no network. Output is SVG. */
(function (root) {
  'use strict';
  var P = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232'.split(' ');
  var STOP = '2331112';
  /* returns {valid, widths:'bar space bar ...' digits, text} */
  function code128(text) {
    text = String(text == null ? '' : text);
    if (!text.length) return { valid: false, error: 'empty' };
    var vals = [104], sum = 104, i, c;
    for (i = 0; i < text.length; i++) {
      c = text.charCodeAt(i);
      if (c < 32 || c > 126) return { valid: false, error: 'char' };
      vals.push(c - 32); sum += (c - 32) * (i + 1);
    }
    vals.push(sum % 103);
    var w = vals.map(function (v) { return P[v]; }).join('') + STOP;
    return { valid: true, widths: w, values: vals.concat([106]), text: text };
  }
  var L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  var PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  function rev(s) { return s.split('').reverse().join(''); }
  function inv(s) { return s.split('').map(function (x) { return x === '1' ? '0' : '1'; }).join(''); }
  function ean13check(d12) { var s = 0, i; for (i = 0; i < 12; i++) s += Number(d12[i]) * (i % 2 ? 3 : 1); return (10 - (s % 10)) % 10; }
  function ean13(text) {
    text = String(text || '').replace(/\s/g, '');
    if (!/^\d{12,13}$/.test(text)) return { valid: false, error: 'digits' };
    var chk = ean13check(text.slice(0, 12));
    if (text.length === 13 && Number(text[12]) !== chk) return { valid: false, error: 'check', expected: chk };
    var d = text.slice(0, 12) + chk, par = PAR[Number(d[0])], bits = '101', i;
    for (i = 1; i <= 6; i++) { var l = L[Number(d[i])]; bits += par[i - 1] === 'L' ? l : rev(inv(l)); }
    bits += '01010';
    for (i = 7; i <= 12; i++) bits += inv(L[Number(d[i])]);
    bits += '101';
    return { valid: true, bits: bits, text: d };
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  /* SVG with width/height in mm so print size is exact. h = bar height mm, mod = module width mm, human = print the text under the bars */
  function svg(kind, text, opt) {
    opt = opt || {}; var mod = opt.mod || 0.33, h = opt.h || 12, human = opt.human !== false, quiet = 10, r, bars = [], x = 0, i, total;
    if (kind === 'ean13') {
      r = ean13(text); if (!r.valid) return null;
      for (i = 0; i < r.bits.length; i++) { if (r.bits[i] === '1') bars.push([x + i, 1]); }
      total = r.bits.length; text = r.text;
    } else {
      r = code128(text); if (!r.valid) return null;
      var pos = 0, on = true; for (i = 0; i < r.widths.length; i++) { var wd = Number(r.widths[i]); if (on) bars.push([pos, wd]); pos += wd; on = !on; }
      total = pos;
    }
    var W = (total + quiet * 2) * mod, th = human ? 3.2 : 0, H = h + th;
    var rects = bars.map(function (b) { return '<rect x="' + ((quiet + b[0]) * mod).toFixed(3) + '" y="0" width="' + (b[1] * mod).toFixed(3) + '" height="' + h + '"/>'; }).join('');
    var t = human ? '<text x="' + (W / 2).toFixed(2) + '" y="' + (h + 2.6) + '" font-size="2.6" text-anchor="middle" font-family="monospace" fill="#000">' + esc(text) + '</text>' : '';
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W.toFixed(2) + 'mm" height="' + H.toFixed(2) + 'mm" viewBox="0 0 ' + W.toFixed(3) + ' ' + H.toFixed(3) + '" preserveAspectRatio="none" shape-rendering="crispEdges"><g fill="#000">' + rects + '</g>' + t + '</svg>';
  }
  root.UnoBC = { code128: code128, ean13: ean13, ean13check: ean13check, svg: svg };
  if (typeof module !== 'undefined') module.exports = root.UnoBC;
})(typeof window !== 'undefined' ? window : globalThis);
