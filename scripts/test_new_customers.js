'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var N = require('../new_customers_module.js');

var failed = 0;
function test(name, fn) {
  try { fn(); console.log('ok  - ' + name); }
  catch (e) { failed += 1; console.error('FAIL - ' + name); console.error('     ' + (e && e.stack ? e.stack : e)); }
}
function has(h, list) { list.forEach(function (s) { assert.ok(h.indexOf(s) !== -1, s); }); }

// Made-up numbers. 7-day 200 is deliberately not 1400 / 8, so a rate worked out on the page would show.
function feed(cac) {
  var daily = [];
  for (var i = 1; i <= 20; i++) daily.push(['2026-12-' + (i < 10 ? '0' : '') + i, 1000 + i, 800, 5, 201.5, i < 7 ? null : 190]);
  daily[9] = ['2026-12-10', null, null, 6, null, null];
  return { schema: 'ltv.v1', as_of: '2026-12-20', target_cost_per_new_customer: 65,
    cac: Object.assign({ d7: { since: '2026-12-14', until: '2026-12-20', days: 7, days_used: 7, ad_spend: 1400, new_customers: 8, cac: 200, meta_spend: 1000, other_spend: 400, meta_only: 125, not_counted: { Bing: 4 } },
      d7_before: { cac: 150 }, d30: { since: '2026-11-21', until: '2026-12-20', days: 30, days_used: 29, ad_spend: 9000, new_customers: 50, cac: 181, not_counted: {} } }, cac),
    daily_columns: ['day', 'ad_spend', 'meta_spend', 'new_customers', 'cac', 'cac_7d'], daily: daily };
}

test('front page: spend, then new customers, then the feed\'s own rate', function () {
  var h = N.blockHtml(feed(), '2026-12-21');
  has(h, ['>$1,400<', '>8<', '>$200<', 'Up from $150 the week before', 'through Dec 20']);
  assert.ok(h.indexOf('Ad spend</span>') < h.indexOf('New customers</span>') && h.indexOf('New customers</span>') < h.indexOf('Cost per new customer</span>'));
  assert.ok(h.indexOf('$175') === -1 && h.indexOf('Old data') === -1);
});

test('the tab splits spend and says what is not counted', function () {
  has(N.tabHtml(feed(), '2026-12-21', 'd7'), ['<b>$1,000</b>', '<b>$400</b>', 'Meta spend only: $125', 'Bing (4 days)', 'Dec 14 to Dec 20', 'The $65 limit']);
  var h = N.tabHtml(feed(), '2026-12-21', 'd30');
  has(h, ['>$181<', '1 day is left out']);
  assert.ok(h.indexOf('the week before') === -1);
});

test('a missing day is a gap in the bars and the line, and a dash in the table', function () {
  var h = N.tabHtml(feed(), '2026-12-21', 'd7', 900);
  assert.strictEqual((h.match(/<path fill="#3987e5" opacity|<path fill="#3987e5" d/g) || []).length, 19);
  assert.strictEqual((h.match(/data-i=/g) || []).length, 20);
  assert.strictEqual(/class="nc-line" d="([^"]+)"/.exec(h)[1].split('M').length - 1, 2);
  has(h, ['<td>Dec 10</td><td>—</td><td>—</td><td>6</td><td>—</td><td>—</td>']);
  assert.ok(!/NaN|undefined|Infinity/.test(h));
});

test('no rate is a dash, never $0', function () {
  var f = feed({ d7: { status: 'insufficient_data', since: '2026-12-14', until: '2026-12-20', days: 7, days_used: 5 } });
  var h = N.blockHtml(f, '2026-12-21') + N.tabHtml(f, '2026-12-21', 'd7');
  has(h, ['—', 'Too many days are missing']);
  assert.ok(!/>\$0</.test(h.replace(/<svg class="nc-chart"[\s\S]*?<\/svg>/, '')) && h.indexOf('NaN') === -1);   // the chart's axis starts at $0
  [null, {}, { schema: 'ltv.v1', as_of: '2026-12-20', cac: { d30: { cac: 149 } } }].forEach(function (g) {   // last one: the feed before `daily`
    assert.ok(N.blockHtml(g, '2026-12-21').indexOf('no daily new-customer data') !== -1 && N.tabHtml(g, '2026-12-21', 'd7').indexOf('$') === -1);
  });
});

test('old data says so', function () { has(N.blockHtml(feed(), '2026-12-25'), ['Old data, through Dec 20']); });

test('page wiring: loaded after LTV, put back after a redraw', function () {
  var read = function (f) { return fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); }, page = read('index.html');
  assert.ok(page.indexOf('ltv_module.js"') < page.indexOf('<script src="new_customers_module.js"></script>'));
  assert.ok(/placeGauge\(\)[^\n]*NewCustomers/.test(read('report_quality_module.js')));
});

if (failed) { console.error(failed + ' failed'); process.exit(1); }
