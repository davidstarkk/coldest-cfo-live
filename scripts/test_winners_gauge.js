'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var W = require('../winners_gauge_module.js');

var failed = 0;
function test(name, fn) {
  try { fn(); console.log('ok  - ' + name); }
  catch (e) { failed += 1; console.error('FAIL - ' + name); console.error('     ' + (e && e.stack ? e.stack : e)); }
}

function feed(over) {
  return Object.assign({
    status: 'ok', as_of: '2026-12-24', winners_live: 4, winners_live_before_cost_test: 7, winners_fading: 1,
    winners_needed_step: 10, step_spend_per_day: 25000, winners_needed_goal: 40, goal_spend_per_day: 100000,
    steps: [{ spend_per_day: 25000, winners_needed: 10 }, { spend_per_day: 100000, winners_needed: 40 }],
    winner_spend_per_day_now: 336, winner_spend_per_day_target: 1000,
    definition: { min_lifetime_spend: 5000, min_lifetime_roas: 2, max_cost_per_new_customer: 65, live_min_spend_7d: 350 },
    active_check: { status: 'applied', pulled_at: '2026-12-25T10:00:00+00:00' }, winners_switched_off: 0,
    new_customer_test: { status: 'applied', until: '2026-12-25', passed: 4, failed: 2, unproven: 1 },
    concepts: [{ concept: '<b>bird</b>', spend_7d_per_day: 336, lifetime_spend: 9000, lifetime_roas: 2.5, cost_per_new_customer: 50, new_customer_test: 'pass' }]
  }, over);
}

test('shows live vs the step and the goal, the reasons and the data date', function () {
  var h = W.html(feed(), '2026-12-26');
  ['wg-big">4<', 'of 10 for $25k a day', 'of 40 for $100k a day', 'through Dec 24', 'wg-big">3<', 'active and close', 'Of the 3 close',
    '2 cost more than $65 per new customer', '1 has too few orders to judge', 'about $336 a day', '1 winner is fading'].forEach(function (s) {
    assert.ok(h.indexOf(s) !== -1, s);
  });
  assert.ok(h.indexOf('Old data') === -1);
  assert.ok(h.indexOf('style="width:10.0%"') !== -1 && h.indexOf('style="width:7.5%"') !== -1);
});

test('a real 0 is shown as 0; a missing feed is a dash, never 0', function () {
  assert.ok(W.html(feed({ winners_live: 0 }), '2026-12-26').indexOf('wg-big">0<') !== -1);
  [null, feed({ status: 'no_feed', winners_live: null })].forEach(function (g) {
    var h = W.html(g, '2026-12-26');
    assert.ok(h.indexOf('wg-big">—<') !== -1 && h.indexOf('wg-big">0<') === -1);
  });
});

test('old data and an old or missing new-customer check say so', function () {
  assert.ok(W.html(feed(), '2026-12-28').indexOf('Old data, through Dec 24') !== -1);
  assert.ok(W.html(feed({ new_customer_test: { status: 'stale', until: '2026-12-01' } }), '2026-12-26').indexOf('last run through Dec 1') !== -1);
  assert.ok(W.html(feed({ new_customer_test: { status: 'not_applied' } }), '2026-12-26').indexOf('looser than the definition') !== -1);
});

test('switched-off ads are named, and an unchecked on/off status says so', function () {
  assert.ok(W.html(feed(), '2026-12-26').indexOf('switched off') === -1);
  assert.ok(W.html(feed({ winners_switched_off: 2 }), '2026-12-26').indexOf('2 more are switched off in Meta and not counted') !== -1);
  assert.ok(W.html(feed({ active_check: undefined }), '2026-12-26').indexOf('Ads switched off this week may still be counted') !== -1);
});

test('ad names are escaped', function () {
  assert.ok(W.html(feed(), '2026-12-26').indexOf('<b>bird') === -1);
});

test('index.html loads the module once', function () {
  var page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.strictEqual((page.match(/<script src="winners_gauge_module.js"><\/script>/g) || []).length, 1);
});

if (failed) process.exit(1);
