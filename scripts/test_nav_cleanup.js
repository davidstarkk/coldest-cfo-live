'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var N = require('../nav_cleanup_module.js');

var failed = 0;
function test(name, fn) {
  try { fn(); console.log('ok  - ' + name); }
  catch (e) { failed += 1; console.error('FAIL - ' + name); console.error('     ' + (e && e.stack ? e.stack : e)); }
}

test('hides exactly the selected dashboard tabs', function () {
  assert.deepStrictEqual(N.HIDDEN.slice().sort(), [
    'analytics', 'bing_ads', 'chatgpt_ads', 'cmasm', 'google_ads', 'meta_ads', 'monthly_pnl', 'news',
    'pinterest_ads', 'predictive', 'reddit_ads', 'scaling', 'snapchat_ads', 'subscriptions'
  ]);
  assert.strictEqual(N.FALLBACK, 'reports');
});

test('hides front-page blocks one by one, and their ids are real', function () {
  N.HIDDEN_BLOCKS.forEach(function (id) {
    assert.ok(N.blocksCss([id]) === 'body #' + id + '{display:none !important}');
    var src = ['new_customers_module.js', 'ltv_module.js'].map(function (f) { return fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); }).join('');
    assert.ok(src.indexOf("box.id = '" + id + "'") !== -1, id);
  });
  assert.strictEqual(N.blocksCss([]), '');
});

test('never hides the tabs that stay', function () {
  ['reports', 'throttles', 'ad_channels', 'cashflow', 'ltv', 'new_customers', 'ytd_pnl', 'secondary_ads', 'intl_meta'].forEach(function (k) {
    assert.strictEqual(N.HIDDEN.indexOf(k), -1, k + ' must stay visible');
  });
});

test('YTD tab says how old its data is instead of showing totals', function () {
  assert.ok(N.ytdNotice({ ytd_through: '2026-06-02', ytd_totals: { net_income: 4337968 } }).indexOf('stops at 2026-06-02') !== -1);
  assert.strictEqual(/\$|4337968/.test(N.ytdNotice({ ytd_through: '2026-06-02', ytd_totals: { net_income: 4337968 } })), false);
  assert.ok(N.ytdNotice(null).indexOf('No year-to-date data') !== -1);
});

test('CSS targets each hidden key by data-tab and nothing else', function () {
  var css = N.css(N.HIDDEN);
  N.HIDDEN.forEach(function (k) { assert.ok(css.indexOf('.tab[data-tab="' + k + '"]') !== -1, k); });
  assert.strictEqual((css.match(/data-tab=/g) || []).length, N.HIDDEN.length);
  assert.ok(/display:none !important/.test(css));
});

test('hidden ad tab keys match the paid channels module tab keys', function () {
  var src = fs.readFileSync(path.join(__dirname, '..', 'paid_channels_module.js'), 'utf8');
  var keys = [];
  src.replace(/tabKey: '([a-z_]+)'/g, function (_, k) { keys.push(k); return _; });
  assert.ok(keys.length >= 7, 'found paid channel tab keys');
  keys.forEach(function (k) { assert.ok(N.HIDDEN.indexOf(k) !== -1, k + ' is hidden'); });
});

test('index.html loads the module once, after report_quality_module.js', function () {
  var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  var tags = html.match(/<script src="nav_cleanup_module.js"><\/script>/g) || [];
  assert.strictEqual(tags.length, 1);
  assert.ok(html.indexOf('report_quality_module.js') < html.indexOf('nav_cleanup_module.js'));
});

if (failed) { console.error('\n' + failed + ' nav cleanup test(s) failed'); process.exit(1); }
console.log('\nAll nav cleanup tests passed');
