'use strict';

var assert = require('assert');
var Q = require('../report_quality_module.js');

var failed = 0;
function test(name, fn) {
  try { fn(); console.log('ok  - ' + name); }
  catch (e) {
    failed += 1;
    console.error('FAIL - ' + name);
    console.error('     ' + (e && e.stack ? e.stack : e));
  }
}

var DAY = '2026-10-27'; // Tuesday

function obs(v) {
  var out = {};
  Q.CHANNELS.forEach(function (k) {
    if (!(k in v)) return; // published rows only carry the channels they had (ColdestWorld.com from 12/15)
    var x = v[k];
    out[k] = x === null ? { revenue: 0, data_available: false, zero_assumed: true } : { revenue: x, data_available: true, zero_assumed: false };
  });
  return out;
}

function partial(date, v, revenue) {
  var ch = obs(v);
  var sum = Q.CHANNELS.reduce(function (s, k) { return s + (v[k] || 0); }, 0);
  return { date: date, report_status: 'partial', channel_observations: ch, provisional_totals: { revenue: revenue == null ? sum : revenue, net_profit: -100 } };
}

var usual = { shopify: 20000, amazon: 12000, tiktok: 20000, whatnot: 8000 };
var history = ['2026-10-20', '2026-10-13', '2026-10-06', '2026-09-29'].map(function (d) { return partial(d, usual); });
function with_(today, extra) { return Q.series([], history.concat([partial(DAY, today, extra)])); }

test('missing Whatnot on a usual show day is a hole, not a loss', function () {
  var q = Q.assess(DAY, with_({ shopify: 20000, amazon: 12000, tiktok: 20000, whatnot: null }));
  assert.strictEqual(q.incomplete, true);
  assert.deepStrictEqual(q.missing.map(function (m) { return [m.label, m.usual]; }), [['Whatnot', 8000]]);
  assert.strictEqual(Q.chip(q).text, 'Whatnot missing');
  assert.ok(/usual Tuesday ≈ \$8,000/.test(Q.checks(q)[0]));
});

test('missing Whatnot on a usual no-show weekday is expected', function () {
  var noShow = ['2026-10-20', '2026-10-13'].map(function (d) { return partial(d, { shopify: 20000, amazon: 12000, tiktok: 20000, whatnot: null }); });
  var q = Q.assess(DAY, Q.series([], noShow.concat([partial(DAY, { shopify: 20000, amazon: 12000, tiktok: 20000, whatnot: null })])));
  assert.strictEqual(q.incomplete, false);
  assert.deepStrictEqual(q.expectedZero, ['whatnot']);
  assert.strictEqual(Q.chip(q).text, '3 of 3 sources in');
});

test('a 60%+ drop is flagged; a promo spike is not', function () {
  var q = Q.assess(DAY, with_({ shopify: 90000, amazon: 12000, tiktok: 3150, whatnot: 8000 }));
  assert.deepStrictEqual(q.anomalies.map(function (a) { return a.label; }), ['TikTok']);
  assert.strictEqual(q.incomplete, false);
});

test('a headline that does not equal its channels is flagged', function () {
  var q = Q.assess(DAY, with_({ shopify: 16958, amazon: 13989, tiktok: 3150, whatnot: 0 }, 3150));
  assert.strictEqual(q.incomplete, true);
  assert.strictEqual(Q.chip(q).text, 'Totals don\'t add up');
});

test('closed REPORTS count as history and win over a partial for the same date', function () {
  var closed = [{ date: '2026-10-20', shop_revenue: 1, amz_revenue: 1, tiktok_revenue: 1, whatnot_revenue: 1 }];
  var map = Q.series(closed, history);
  assert.strictEqual(map['2026-10-20'].closed, true);
  assert.strictEqual(map['2026-10-20'].channels.shopify, 1);
});

test('readable money, ET times and weekday dates', function () {
  assert.strictEqual(Q.money(-3856.13), '−$3,856.13');
  assert.strictEqual(Q.money(8114.5, 0), '$8,115');
  assert.strictEqual(Q.money(null), '—');
  assert.strictEqual(Q.stampET('2026-10-28T13:30:50.870845+00:00'), 'Oct 28, 9:30 AM ET');
  assert.strictEqual(Q.dayLabel('2026-10-27'), 'Tue, Oct 27');
});

/* ---------------------------------------------------------- 30-day window */

function closedRow(date, rev, ads, net, orders) {
  return { date: date, total_revenue: rev, total_ad_spend: ads, net_profit: net, total_orders: orders,
    shop_revenue: rev / 2, amz_revenue: rev / 4, tiktok_revenue: rev / 4, whatnot_revenue: 0,
    shop_ad_spend: ads, amz_ad_spend: 0, tiktok_ad_spend: 0, whatnot_ad_spend: 0,
    shop_net_profit: net, amz_net_profit: 0, tiktok_net_profit: 0, whatnot_net_profit: 0 };
}

function dailyRow(date, v, net) {
  var r = partial(date, v);
  var sum = Q.CHANNELS.reduce(function (s, k) { return s + (v[k] || 0); }, 0);
  r.provisional_totals = { revenue: sum, ads: 1000, net_profit: net == null ? 500 : net, orders: 100 };
  Q.CHANNELS.forEach(function (k) {
    var c = r.channel_observations[k];
    if (!c) return;
    c.known_ads = k === 'shopify' ? 1000 : 0;
    c.net_profit = k === 'shopify' ? (net == null ? 500 : net) : 0;
  });
  return r;
}

test('30-day window is 30 calendar days ending at the latest day, not the last 30 REPORTS rows', function () {
  // 28 closed September rows + 2 closed November rows (the 10/31 + 11/01 cutover), 11/02 partial.
  var closed = [];
  for (var i = 0; i < 28; i++) closed.push(closedRow(shift('2026-09-27', -i), 100000, 20000, 10000, 1000));
  closed.push(closedRow('2026-10-31', 40000, 16000, -2000, 900));
  closed.push(closedRow('2026-11-01', 88000, 18000, 20000, 1500));
  var open = [dailyRow('2026-11-02', usual, 14000)];
  var w = Q.rolling(Q.series(closed, open), 30);
  assert.strictEqual(w.start, '2026-10-04');
  assert.strictEqual(w.end, '2026-11-02');
  assert.deepStrictEqual(w.used, ['2026-10-31', '2026-11-01', '2026-11-02']);
  assert.strictEqual(w.closedDays, 2);
  assert.strictEqual(w.partialDays, 1);
  assert.strictEqual(w.missing.length, 27);
  assert.strictEqual(w.days, 3);
  assert.strictEqual(Math.round(w.avg.revenue), Math.round((40000 + 88000 + 60000) / 3));
  assert.strictEqual(Q.windowLabel(w), 'Sun, Oct 4 – Mon, Nov 2 · 3 of 30 days · 2 closed + 1 daily report');
  assert.ok(/No report: .*Sun, Oct 4/.test(Q.windowNote(w)));
});

test('closed rows win over a daily report for the same date; missing days are never filled', function () {
  var closed = [closedRow('2026-10-27', 50000, 10000, 5000, 400)];
  var open = [dailyRow('2026-10-27', usual, 999), dailyRow('2026-10-26', usual)];
  var w = Q.rolling(Q.series(closed, open), 7);
  assert.strictEqual(w.sum.revenue, 50000 + 60000);
  assert.strictEqual(w.sum.net_profit, 5000 + 500);
  assert.deepStrictEqual(w.missing, ['2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25']);
  assert.strictEqual(w.mer, (50000 + 60000) / (10000 + 1000));
});

test('an incomplete daily report (hole or headline mismatch) is excluded from the average and named', function () {
  var rows = history.map(function (r) { return dailyRow(r.date, usual); });
  var hole = dailyRow(DAY, { shopify: 20000, amazon: 12000, tiktok: 20000, whatnot: null }, -6000);
  var w = Q.rolling(Q.series([], rows.concat([hole])), 30);
  assert.strictEqual(w.end, DAY);
  assert.deepStrictEqual(w.excluded, [{ date: DAY, reason: 'Whatnot missing' }]);
  assert.strictEqual(w.used.indexOf(DAY), -1);
  assert.strictEqual(w.days, 4);
  assert.strictEqual(w.avg.net_profit, 500);
  assert.ok(/Excluded \(incomplete\): Tue, Oct 27 — Whatnot missing/.test(Q.windowNote(w)));
});

test('channel dist comes from the same window: closed per-channel nets plus partial observations', function () {
  var closed = [closedRow('2026-10-27', 40000, 8000, 4000, 400)];
  var open = [dailyRow('2026-10-26', usual, 700)];
  var w = Q.rolling(Q.series(closed, open), 7);
  var d = Q.rollingDist(w);
  assert.strictEqual(d.start_date, '2026-10-21');
  assert.strictEqual(d.end_date, '2026-10-27');
  assert.strictEqual(d.days, 2);
  assert.strictEqual(d.revenue.shopify, 20000 + 20000);
  assert.strictEqual(d.revenue.total, 40000 + 60000);
  assert.strictEqual(d.ad_spend.shopify, 8000 + 1000);
  assert.strictEqual(d.profit.shopify, 4000 + 700);
  assert.strictEqual(d.channel_mer.whatnot, null);
  assert.strictEqual(d.channel_mer.shopify, Math.round(40000 / 9000 * 10000) / 10000);
  assert.strictEqual(d.report_days, 1);
  assert.strictEqual(d.partial_days, 1);
  assert.ok(/5 day\(s\) left out, not zero-filled/.test(d.note));
});

test('MER header is company-wide (all channels) over 7 calendar days, with deltas only from full windows', function () {
  var rows = [];
  for (var i = 0; i < 14; i++) {
    var p = partial(shift('2026-11-11', -i), usual);
    p.provisional_totals = { revenue: 60000, ads: i < 7 ? 20000 : 15000, net_profit: 6000 };
    rows.push(p);
  }
  var h = Q.merHeader(Q.series([], rows));
  assert.strictEqual(h.window.start, '2026-11-05');
  assert.strictEqual(h.mer, 3);
  assert.strictEqual(h.revenue, 420000);
  assert.strictEqual(h.ads, 140000);
  assert.strictEqual(h.margin_pct, 10);
  assert.strictEqual(h.wow, -1);
  assert.ok(Math.abs(h.dod - (3 - 420000 / 135000)) < 1e-9);
  var gap = Q.merHeader(Q.series([], rows.slice(0, 3).concat(rows.slice(4))));
  assert.strictEqual(gap.complete, false);
  assert.strictEqual(gap.dod, null, 'no delta from a window with a missing day');
  assert.deepStrictEqual(gap.window.missing, ['2026-11-08']);
});

test('latest-day header is the full date', function () {
  assert.strictEqual(Q.longDate('2026-11-11'), 'Wednesday, November 11, 2026');
});

function shift(date, days) {
  var d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/* ColdestWorld.com (David 12/15): optional channel, same rule as report_quality.OPTIONAL. */
test('ColdestWorld.com absent or not connected is neither a hole nor a source', function () {
  var base = { shopify: 20000, amazon: 12000, tiktok: 20000, whatnot: 8000 };
  var q = Q.assess(DAY, with_(base));
  assert.strictEqual(q.status.coldestworld, 'not_connected');
  assert.strictEqual(q.incomplete, false);
  assert.strictEqual(q.sourcesExpected, 4);
  var row = partial(DAY, base);
  row.channel_observations.coldestworld = { revenue: 0, data_available: false, zero_assumed: true, not_connected: true };
  q = Q.assess(DAY, Q.series([], history.concat([row])));
  assert.strictEqual(q.status.coldestworld, 'not_connected');
  assert.deepStrictEqual(q.missing, []);
});

test('ColdestWorld.com in counts as a fifth source and adds to the headline check', function () {
  var v = { shopify: 20000, amazon: 12000, tiktok: 20000, whatnot: 8000, coldestworld: 412 };
  var q = Q.assess(DAY, with_(v));
  assert.strictEqual(q.status.coldestworld, 'in');
  assert.strictEqual(q.sourcesIn, 5);
  assert.strictEqual(q.sourcesExpected, 5);
  assert.strictEqual(q.mismatch, null);
});

test('ColdestWorld.com missing after its feed went live is a hole', function () {
  var cwHistory = ['2026-10-20', '2026-10-13', '2026-10-06'].map(function (d) {
    return partial(d, { shopify: 20000, amazon: 12000, tiktok: 20000, whatnot: 8000, coldestworld: 400 });
  });
  var today = partial(DAY, { shopify: 20000, amazon: 12000, tiktok: 20000, whatnot: 8000, coldestworld: null });
  var q = Q.assess(DAY, Q.series([], cwHistory.concat([today])));
  assert.deepStrictEqual(q.missing.map(function (m) { return m.label; }), ['ColdestWorld.com']);
  assert.strictEqual(q.incomplete, true);
});

test('closed rows read coldestworld_* fields; older closed rows are not connected', function () {
  var map = Q.series([{ date: DAY, total_revenue: 1, coldestworld_revenue: 412 }, { date: '2026-10-20', total_revenue: 1 }], []);
  assert.strictEqual(map[DAY].channels.coldestworld, 412);
  assert.strictEqual(map['2026-10-20'].off.coldestworld, true);
});

test('30-day pies take ColdestWorld.com from its sales feed on days without an observation', function () {
  var base = { shopify: 20000, amazon: 12000, tiktok: 20000, whatnot: 8000 };
  var rows = [];
  for (var i = 6; i >= 1; i--) rows.push(partial(shift(DAY, -i), base));
  var observed = partial(DAY, { shopify: 20000, amazon: 12000, tiktok: 20000, whatnot: 8000, coldestworld: 300 });
  rows.push(observed);
  var w = Q.rolling(Q.series([], rows), 7);
  assert.strictEqual(w.observed.coldestworld[DAY], true);
  var feed = {};
  feed[shift(DAY, -2)] = { revenue: 100, orders: 3, cost_pct: 20 };
  feed[shift(DAY, -1)] = { revenue: 50, orders: 1, cost_pct: 20 };
  feed[DAY] = { revenue: 999, orders: 9, cost_pct: 20 }; // the day's own observation wins
  var d = Q.rollingDist(w, function (day) { return feed[day] || null; });
  assert.strictEqual(d.revenue.coldestworld, 450);
  assert.strictEqual(d.coldestworld_feed_days, 2);
  assert.ok(/ColdestWorld\.com from its sales feed on 2 days/.test(d.note));
  assert.strictEqual(d.ad_spend.coldestworld, 0);
  assert.strictEqual(d.channel_mer.coldestworld, null);
  // without a feed nothing is added and nothing is zero-filled
  var bare = Q.rollingDist(w);
  assert.strictEqual(bare.revenue.coldestworld, 300);
  assert.strictEqual(bare.coldestworld_feed_days, 0);
});

test('30-day pies draw five channels when ColdestWorld.com sold in the window', function () {
  var D = {
    start_date: '2026-11-14', end_date: '2026-12-13', days: 30,
    revenue: { shopify: 600000, amazon: 300000, tiktok: 200000, whatnot: 90000, coldestworld: 872.36, total: 1190872.36 },
    ad_spend: { shopify: 200000, amazon: 60000, tiktok: 40000, whatnot: 0, coldestworld: 0, total: 300000 },
    profit: { shopify: 90000, amazon: 50000, tiktok: 30000, whatnot: 20000, coldestworld: 697.89, total: 190697.89 },
    channel_mer: { shopify: 3, amazon: 5, tiktok: 5, whatnot: null, coldestworld: null },
    channel_margin_pct: { shopify: 15, amazon: 16.67, tiktok: 15, whatnot: 22.22, coldestworld: 80 }
  };
  var html = Q.piesHtml(D);
  function count(re) { return (html.match(re) || []).length; }
  assert.strictEqual(count(/data-channel="coldestworld"/g), 4, 'revenue, ad spend, profit legend + MER cell');
  assert.ok(html.indexOf('ColdestWorld.com · no paid ads') >= 0);
  assert.ok(html.indexOf('COLDESTWORLD.COM MER') >= 0);
  assert.ok(html.indexOf('/ CW 80%') >= 0);
  assert.strictEqual(count(/data-channel="whatnot"/g), 3, 'Whatnot Ads is left out of the spend legend at $0, like the template');
  assert.ok(html.indexOf('2026-11-14 → 2026-12-13 · 30 days') >= 0, 'subline keeps the template format fixPiesNote reads');
  // no ColdestWorld.com sales in the window: four channels, as before
  D.revenue.coldestworld = 0; D.profit.coldestworld = 0;
  html = Q.piesHtml(D);
  assert.strictEqual((html.match(/data-channel="coldestworld"/g) || []).length, 0);
});


// Executive Pulse uses the existing windows and never allocates unrelated ad costs.
test('channel footer sums unrounded amounts, orders and weighted ratios across all three periods', function () {
  const reports = [{date:'2026-12-01', shop_revenue:500, shop_ad_spend:40, shop_net_profit:50, shop_orders:10}];
  const row = (date, revenue) => ({date, channel_observations:{
    shopify:{revenue,known_ads:20,net_profit:11.45,orders:4},
    amazon:{revenue:60,known_ads:10,net_profit:-2.30,orders:1}
  }});
  const map = Q.series(reports, [row('2026-12-18',90), row('2026-12-19',40)]);
  const keys = Object.keys(map).sort().reverse();
  for (const [days,rev,ads,profit,orders] of [[1,100,30,9.15,5],[7,250,60,18.30,10],[30,750,100,68.30,20]]) {
    const {total} = Q.pulseChannels(map, keys.filter(d => Date.parse(keys[0])-Date.parse(d)<days*86400000));
    assert.strictEqual(total.revenue,rev);
    assert.strictEqual(total.ads,ads);
    assert.strictEqual(total.orders,orders);
    assert.ok(Math.abs(total.profit-profit)<0.00001);
    assert.ok(Math.abs(total.margin-100*profit/rev)<0.00001);
    assert.strictEqual(total.mer,rev/ads);
    assert.strictEqual(total.share,100);
  }
});
test('channel totals distinguish missing observations, report zeros, and supplementary sales',function () {
  const map = Q.series([], [{date:'2026-12-19',channel_observations:{shopify:{revenue:0,known_ads:0,net_profit:0,orders:0}}}]);
  const a = Q.pulseChannels(map, Object.keys(map));
  assert.deepStrictEqual(a.rows,[]); // No activity, even though a zero was reported.
  assert.strictEqual(a.total.revenue,0);
  assert.strictEqual(a.total.mer,null);
  assert.strictEqual(a.total.margin,null);
  const b = Q.pulseChannels(map, Object.keys(map),()=>({revenue:50,cost_pct:20,orders:2}));
  assert.strictEqual(b.total.profit,40);
  assert.strictEqual(b.total.orders,2);
  assert.strictEqual(b.feedDays,1);
  assert.strictEqual(Q.pulseChannels(map,[]).total.profit,null);
});

test('AppLovin daily spend replaces a provisional zero only once', function () {
  const pc=require('../paid_channels_module.js');
  const make=d=>({date:d,advertising_sources:{applovin:null},
    provisional_totals:{ads:20,net_profit:60,revenue:100},
    channel_observations:{shopify:{known_ads:20,revenue:100,net_profit:60}},
    zero_assumptions:['applovin: unavailable spend uses a $0 assumption.'],
    blockers:['applovin spend not verified for '+d+'.']});
  const rows=['2026-12-19','2026-12-18','2026-12-17','2026-12-16','2026-12-15'].map(make);
  const feed={};
  rows.forEach(r=>{feed[r.date]={spend:12.50,complete:true,clicks:10,conversions:1,platform_revenue:18};});
  feed[rows[1].date].complete=false;
  rows[2].advertising_sources.applovin={spend:4,complete:true};
  feed[rows[4].date].spend=null;
  global.PARTIAL_REPORTS=rows;
  global.REPORTS=[{date:rows[3].date}];
  try {
    pc._setDailyFile('applovin',{by_date:feed});
    pc.applyAppDaily();
    pc.applyAppDaily();
    assert.strictEqual(rows[0].provisional_totals.ads,32.5);
    assert.strictEqual(rows[0].provisional_totals.net_profit,47.5);
    assert.strictEqual(rows[0].provisional_totals.revenue,100);
    assert.strictEqual(rows[0].channel_observations.shopify.known_ads,32.5);
    assert.strictEqual(rows[0].blockers.length,0);
    assert.strictEqual(rows[0].zero_assumptions.length,0);
    rows.slice(1).forEach(r=>assert.strictEqual(r.provisional_totals.ads,20));
    assert.ok(pc.detailBreakdownHtml(rows[0].date,true).includes('AppLovin'));
    assert.ok(!pc.detailBreakdownHtml(rows[1].date,true).includes('AppLovin'));
  } finally {
    pc._setDailyFile('applovin',null);
    delete global.PARTIAL_REPORTS;
    delete global.REPORTS;
  }
});

test('Active rows follow the date window and include late attribution without double counting spend', function () {
  const dates=['2026-12-18','2026-12-19'];
  const map=Q.series([],dates.map((date,i)=>({date,
    channel_observations:{whatnot:{revenue:i?0:10,known_ads:i?0:5},amazon:{revenue:0,known_ads:0}},
    advertising_sources:{applovin:{complete:true,spend:i?8:0,clicks:i?12:0,conversions:1,revenue:20},
      tiktok_ads:{closed_day:true,complete:false,spend:6,shop_spend:4,unallocated_spend:2},
      reddit_ads:{complete:false,spend:2},pinterest_ads:{complete:true,spend:0}}
  })));
  const day=Q.pulseAds(map,dates.slice(1));
  assert.deepStrictEqual(day.rows.map(r=>r.key),['applovin','tiktok_ads']);
  assert.strictEqual(day.cents,1400);
  assert.strictEqual(Q.pulseChannels(map,dates.slice(1)).rows.length,0);
  assert.strictEqual(Q.pulseChannels(map,dates).rows.length,1);
  const both=Q.pulseAds(map,dates);
  assert.strictEqual(both.cents,2500);
  assert.strictEqual(both.app.revenue,40);
  assert.strictEqual(both.app.sales,2);
  assert.strictEqual(both.rows.find(r=>r.key==='applovin').days,1);
});

test('one period selector drives both breakdowns across a year boundary', function () {
  const dates=Array.from({length:366},(_,i)=>new Date(Date.UTC(2026,0,15-i)).toISOString().slice(0,10));
  const rows=dates.map(d=>Object.assign(closedRow(d,100,10,20,4),{
    advertising_sources:{meta:{complete:true,spend:10}}
  }));
  const map=Q.series(rows,[]);
  for (const n of [1,7,30,60,90,365]) {
    const html=Q.pulseSummary(map,n,0,dates[0]);
    assert.strictEqual((html.match(/class="ep-tabs"/g)||[]).length,1);
    assert.strictEqual((html.match(/data-ep="/g)||[]).length,6);
    assert.strictEqual((html.match(/aria-pressed="true"/g)||[]).length,1);
    assert.ok(html.includes('data-ep="'+n+'" aria-controls="ep-channels ep-ads" aria-pressed="true"'));
    assert.ok(html.indexOf('class="ep-tabs"')<html.indexOf('id="ep-channels"'));
    assert.ok(html.indexOf('id="ep-channels"')<html.indexOf('id="ep-ads"'));
    const totals=html.split('<tfoot>');
    assert.ok(totals[1].split('</tfoot>')[0].includes(Q.money(n*100,0)));
    assert.ok(totals[2].split('</tfoot>')[0].includes(Q.money(n*10)));
    assert.ok(!html.includes('days included'));
    assert.ok(html.includes('Yesterday · Revenue'));
    if(n===365) assert.ok(html.includes('Jan 16, 2025 – Jan 15, 2026'));
  }
  delete map[dates[12]];
  delete map[dates[35]];
  const html=Q.pulseSummary(map,365,0,dates[0]);
  assert.ok(html.includes('363 of 365 days included'));
  assert.ok(html.includes('$36,300'));
  assert.ok(html.includes('$3,630.00'));
  assert.ok(!html.includes('<th>Change</th>'));
});

if (failed) {
  console.error('\n' + failed + ' report quality test(s) failed');
  process.exit(1);
}
console.log('\nAll report quality tests passed');
