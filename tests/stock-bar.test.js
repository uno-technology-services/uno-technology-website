#!/usr/bin/env node
'use strict';
/* Smart Stock Bar: the reading is the product's own, the four states come from its reorder point, and a
   product without thresholds never gets a percentage. Run: node tests/stock-bar.test.js */
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..');
const S = require(path.join(R, 'assets/uno-stock.js'));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };

/* bands, all from a reorder point of 10 */
ok('zero is out', S.of(0, 10).state === 'out');
ok('under half the reorder point is critical', S.of(4, 10).state === 'crit');
ok('between half and the reorder point is low', S.of(7, 10).state === 'low');
ok('on the reorder point is near-reorder', S.of(10, 10).state === 'watch');
ok('well above the reorder point is healthy', S.of(16, 10).state === 'ok');

/* the same quantity reads differently when the product's own thresholds differ */
ok('same qty, different thresholds, different state', S.of(40, 10).state === 'ok' && S.of(40, 300).state === 'crit');
ok('a large reorder point is not judged by a small one', S.of(400, 300).state === 'watch');

/* no thresholds: a clear state, never a made-up ratio */
const nb = S.of(12, 0);
ok('no reorder point is the no-bounds state', nb.state === 'none' && nb.hasBounds === false);
ok('no reorder point reports no percentage and no suggestion', nb.pct === null && nb.reorder === 0);

/* reorder point set, shelf top missing or unusable: the warning stands, the ratio does not */
const mo = S.of(4, 10);
ok('min only keeps the critical state', mo.state === 'crit' && mo.hasMin === true && mo.hasMax === false);
ok('min only is not a bounded reading', mo.hasBounds === false);
ok('min only claims no percentage', mo.pct === null && mo.minPct === null);
ok('min only suggests no refill quantity', mo.reorder === 0);
ok('min only still bands by the product reorder point', S.of(7, 10).state === 'low' && S.of(16, 10).state === 'ok');
ok('a shelf top below the reorder point is not a shelf', S.of(20, 10, 5).hasMax === false && S.of(20, 10, 5).pct === null);
ok('a shelf top equal to the reorder point is not a shelf', S.of(20, 10, 10).hasMax === false);
ok('an unusable shelf top draws the min-only rail, not a fill', /is-minonly/.test(S.bar(4, 10, 0)) && !/--ssb-p/.test(S.bar(4, 10, 0)));

/* scale and tick */
ok('fill is qty over the shelf top', Math.round(S.of(25, 10, 50).pct) === 50 && Math.round(S.of(20, 10, 40).pct) === 50);
ok('no shelf top means no fill at all', S.of(10, 10).pct === null && S.of(10, 10).hasBounds === false);
ok('the reorder point is drawn as a tick', Math.round(S.of(10, 10, 20).minPct) === 50);
ok('an explicit max sets both scale and tick', Math.round(S.of(20, 10, 40).pct) === 50 && Math.round(S.of(20, 10, 40).minPct) === 25);
ok('fill never runs past the end', S.of(9999, 10, 20).pct === 100);
ok('the suggestion tops the shelf up', S.of(3, 10, 20).reorder === 17 && S.of(19, 10, 20).reorder === 1);

/* markup */
const bar = S.bar(7, 10, 20);
ok('the bar carries its state', /data-state="low"/.test(bar));
ok('the bar carries the fill and the tick as custom properties', /--ssb-p:35\.0%/.test(bar) && /--ssb-min:50\.0%/.test(bar));
ok('a min-only bar keeps its state but no fill or tick', /data-state="low"/.test(S.bar(7, 10)) && /is-minonly/.test(S.bar(7, 10)) && !/--ssb-min/.test(S.bar(7, 10)));
ok('a no-bounds bar draws no fill and no tick', !/--ssb-min/.test(S.bar(7, 0)) && /data-state="none"/.test(S.bar(7, 0)));
ok('labels exist in both languages', S.word('low', false) === 'مخزون منخفض' && S.word('low', true) === 'Low');

/* wiring */
const html = fs.readFileSync(path.join(R, 'pos.html'), 'utf8');
const js = fs.readFileSync(path.join(R, 'assets/pos.js'), 'utf8');
const live = fs.readFileSync(path.join(R, 'assets/pos-live.js'), 'utf8');
const css = fs.readFileSync(path.join(R, 'assets/uno-stock.css'), 'utf8');
const tillCss = fs.readFileSync(path.join(R, 'assets/pos-till.css'), 'utf8');
const sw = fs.readFileSync(path.join(R, 'sw.js'), 'utf8');
ok('the till loads the component before pos.js', html.indexOf('assets/uno-stock.js') > 0 && html.indexOf('assets/uno-stock.js') < html.indexOf('assets/pos.js'));
ok('the tile reads the product thresholds', /UnoStock\.of\(p\.stock, minQ, maxQ\)/.test(js) && /UnoStock\.bar\(p\.stock, minQ, maxQ/.test(js));
ok('the fixed "under 10" rule is gone', !/p\.stock <= 10/.test(js));
ok('weighted stock is compared in its own unit', /p\.weighted \? \(Number\(p\.min\) \|\| 0\) \* 1000/.test(js));
ok('the catalogue carries the reorder point', /core_item_settings\?select=product_id,min_qty/.test(live) && /min: MIN\[p\.id\] \|\| 0/.test(live));
ok('all four states have a colour', ['ok', 'watch', 'low', 'crit', 'out'].every((s) => css.includes('.ssb[data-state=' + s + ']')));
ok('the no-bounds track is hatched, not filled', /\.ssb\[data-state=none\],[\s\S]{0,80}repeating-linear-gradient/.test(css));
ok('the min-only track is a rail with no fill', /\.ssb\.is-minonly\{ background:var\(--ssb-c/.test(css) && /\.ssb\.is-minonly \.ssb-fill/.test(css));
ok('reduced motion drops the fill transition', /prefers-reduced-motion[\s\S]{0,120}\.ssb-fill\{ transition:none/.test(css));
ok('the offline shell caches the component and its paint', sw.includes('assets/uno-stock.js') && sw.includes('assets/uno-stock.css'));
ok('the till sizes the bar inside its tile', /\.tile \.t-ssb\{[^}]*align-self:stretch/.test(tillCss));
ok('the ERP balances cell opens into its numbers', /\.ssb-cell > summary/.test(css) && /\.ssb-sug\.is-none/.test(css));
const erp = fs.readFileSync(path.join(R, 'erp.html'), 'utf8');
const inv = fs.readFileSync(path.join(R, 'assets/erp-inventory.js'), 'utf8');
ok('the ERP page loads the same reading', erp.includes('assets/uno-stock.js') && erp.includes('assets/uno-stock.css'));
ok('the balances table uses it instead of a bare pill', /stockCell\(r\)/.test(inv) && !/key: 'status', label: t\('app\.status'\)/.test(inv));
/* the shelf top is a real field now: schema, item settings, balances and the till all carry it */
const schema = fs.readFileSync(path.join(R, 'local/schema.sql'), 'utf8');
const server = fs.readFileSync(path.join(R, 'local/server.js'), 'utf8');
ok('the catalogue stores a shelf top', /max_qty REAL NOT NULL DEFAULT 0/.test(schema));
ok('an existing database file gets the column added', /alter table core_item_settings add column max_qty/.test(server));
ok('the item settings RPC writes the shelf top', /set sku=\?,min_qty=\?,max_qty=\?/.test(server) && /given\(p\.max\)/.test(server));
ok('a shelf top at or below the reorder point is refused', /max <= min\) raise/.test(server));
ok('the balances RPC returns the shelf top', /max_qty: s\.max_qty \|\| 0/.test(server));
ok('the till catalogue carries the shelf top', /max: s\.max_qty \|\| 0/.test(server) && /product_id,min_qty,max_qty/.test(live));
ok('the till hands the shelf top to the bar', /UnoStock\.of\(p\.stock, minQ, maxQ\)/.test(js) && /UnoStock\.bar\(p\.stock, minQ, maxQ/.test(js));
ok('the item screen edits both limits', /id: 'sl-min'/.test(inv) && /id: 'sl-max'/.test(inv) && /save-stock-limits/.test(inv));

ok('the ERP ledger rows carry the bar', /UnoStock\.bar\(r\.balance_after, p\.min, p\.max/.test(fs.readFileSync(path.join(R, 'assets/erp2-books.js'), 'utf8')));
ok('the stock ledger reads each balance against the product limits', /H\.balAfter = function/.test(inv) && /S\.bar\(m\.balance_after, p\.min, p\.max/.test(inv) && /\.ssb-led/.test(css));
console.log('== stock bar: ' + pass + ' passed, ' + fail + ' failed ==');
