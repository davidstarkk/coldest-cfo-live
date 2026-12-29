'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var L = require('../ltv_module.js');

var failed = 0;
function test(name, fn) {
  try { fn(); console.log('ok  - ' + name); }
  catch (e) { failed += 1; console.error('FAIL - ' + name); console.error('     ' + (e && e.stack ? e.stack : e)); }
}

function win(net, more) { return Object.assign({ net: net, contribution: net * 0.7, ltv_to_cac: net / 100, contribution_to_cac: net * 0.007, customers: 1000, first_orders: ['2025-01-01', '2025-12-28'] }, more); }
function feed(over) {
  return Object.assign({
    schema: 'ltv.v1', status: 'ok', as_of: '2026-12-28',
    ltv: { d0: win(70), d30: win(90), d60: win(101), d90: win(110), d180: win(130), d365: win(152) },
    all_time: win(173, { every_customer: { customers: 312663, net: 134 }, by_year: [{ year: 2025, customers: 10, net: 172, orders_per_customer: 2.24 }] }),
    cac: { d30: { cac: 144 }, d90: { cac: 145, ad_spend: 1662792, new_customers: 11467, days: 90, days_used: 88, meta_only: 110 } },
    margin: { contribution_margin_pct: 71.2, cogs_on_fallback_pct: 26.1 },
    cohorts: [{ month: '2025-01', customers: 5, d30: 85, d90: 95, d365: 128, meta_google_cac: 45, blended_cac: null },
      { month: '2025-02', customers: 6, d30: 92, d90: 108, d365: null, meta_google_cac: 58, blended_cac: null },
      { month: '2026-12', customers: 7, partial: true, d30: null, d90: null, d365: null, meta_google_cac: 126, blended_cac: 147 }]
  }, over);
}
function has(h, list) { list.forEach(function (s) { assert.ok(h.indexOf(s) !== -1, s); }); }

test('front page: cost, 365-day and all-time LTV side by side, in that order', function () {
  var h = L.blockHtml(feed(), '2026-12-29');
  has(h, ['>$145<', '>$152<', '>$173<', '>$1.06<', 'The same 1,000 customers', 'through Dec 28']);
  assert.ok(h.indexOf('Cost per new customer') < h.indexOf('LTV, 365 days') && h.indexOf('LTV, 365 days') < h.indexOf('LTV, all time'));
  assert.ok(h.indexOf('Old data') === -1);
});

test('the tab shows every window, the months and the years', function () {
  has(L.tabHtml(feed(), '2026-12-29'), ['<td>30 days</td>', '<td>60 days</td>', '<td>90 days</td>', '<td>365 days</td>', '<td>All time</td>', 'Jan 2025', 'Dec 2026 <small>so far</small>', '<td>2025</td>', '<td>Every customer</td><td>312,663</td><td>$134</td>', '88 of the last 90 days']);
});

test('a missing value is a dash, never $0', function () {
  var h = L.blockHtml(feed({ cac: { d30: {}, d90: { status: 'insufficient_data' } }, all_time: null }), '2026-12-29');
  has(h, ['—']);
  assert.ok(h.indexOf('$0') === -1);
  [null, {}, { schema: 'ltv.v1', status: 'no_feed', as_of: null }].forEach(function (g) {
    assert.ok(L.blockHtml(g, '2026-12-29').indexOf('no data right now') !== -1 && L.tabHtml(g, '2026-12-29').indexOf('$') === -1);
  });
});

test('a month without a value breaks the chart line, and the month in progress is left off', function () {
  var f = feed(); f.cohorts.splice(1, 0, { month: '2025-01x', customers: 1, d90: null, meta_google_cac: 50 });
  var h = L.tabHtml(f, '2026-12-29');
  assert.strictEqual((h.match(/data-i=/g) || []).length, 3);
  assert.ok(/<path d="M[\d. ]+M[\d. ]+" stroke="#00a5bb"/.test(h));
});

test('old data says so', function () {
  has(L.blockHtml(feed(), '2027-02-10'), ['Old data, through Dec 28']);
});

test('page wiring: loaded before the pulse panel is used, put back after a redraw', function () {
  var read = function (f) { return fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); };
  assert.ok(read('index.html').indexOf('<script src="ltv_module.js"></script>') !== -1);
  assert.ok(/placeGauge\(\)[^\n]*LtvCac/.test(read('report_quality_module.js')));
});

if (failed) { console.error(failed + ' failed'); process.exit(1); }
