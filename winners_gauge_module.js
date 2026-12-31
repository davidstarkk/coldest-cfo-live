/* =====================================================================
   COLDEST · WINNERS GAUGE — live winning Meta concepts vs needed (David 12/26)
   ---------------------------------------------------------------------
   "How many winners do we have live versus how many do we need. Almost
   like a visual gauge, a small block near the top, that we monitor
   every day."

   Draws ads_throttle/winners_gauge.json as the data repo built it
   (davidstarkk/coldest-cfo-dashboard, cfo_backend/winners_gauge.py; the
   definition and targets are ops/plan/winner_targets.json there). No
   count is worked out here. Data older than OLD_AFTER_DAYS is marked
   old, and an unreadable feed shows a dash, never 0.
   ===================================================================== */
(function (root) {
  'use strict';

  var FEED = 'ads_throttle/winners_gauge.json';
  var OLD_AFTER_DAYS = 3;
  var VERDICT = { pass: 'Winner', fail: 'Costs too much', unproven: 'Too few orders', not_checked: 'Not checked' };

  function num(v) { if (v == null || v === '') return null; var n = Number(v); return Number.isFinite(n) ? n : null; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; });
  }
  function int(v) { var n = num(v); return n == null ? '—' : Math.round(n).toLocaleString('en-US'); }
  function usd(v) { var n = num(v); return n == null ? '—' : '$' + Math.round(n).toLocaleString('en-US'); }
  function kday(v) { var n = num(v); return n == null ? '—' : '$' + int(n / 1000) + 'k'; }
  function x(v) { var n = num(v); return n == null ? '—' : n.toFixed(1) + 'x'; }
  function day(d) {
    var t = d ? new Date(d + 'T00:00:00Z') : null;
    return t && !isNaN(t) ? t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '—';
  }
  function ageDays(asOf, today) { return Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(asOf + 'T00:00:00Z')) / 864e5); }

  function bar(g) {
    var goal = num(g.winners_needed_goal), live = num(g.winners_live), before = num(g.winners_live_before_cost_test);
    function at(v) { return Math.max(0, Math.min(100, v / goal * 100)).toFixed(1) + '%'; }
    var close = Math.max(0, (before || 0) - live);
    return '<div class="wg-bar" role="img" aria-label="' + esc(live + ' winners live, ' + close + ' more close, ' + g.winners_needed_step + ' needed for ' + kday(g.step_spend_per_day) +
      ' a day, ' + goal + ' needed for ' + kday(g.goal_spend_per_day) + ' a day') + '">' +
      '<div class="wg-track">' + (live ? '<i class="wg-live" style="width:' + at(live) + '" title="' + int(live) + ' live winners"></i>' : '') +
      (close ? '<i class="wg-close" style="width:' + at(close) + '" title="' + int(close) + ' pass spend and ROAS, not the new-customer cost"></i>' : '') + '</div>' +
      (g.steps || []).filter(function (s) { return num(s.winners_needed) <= goal; }).map(function (s) {
        var key = s.spend_per_day === g.step_spend_per_day || s.spend_per_day === g.goal_spend_per_day;
        return '<span class="wg-tick' + (key ? ' wg-key' : '') + (num(s.winners_needed) === goal ? ' wg-end' : '') + '" style="left:' + at(s.winners_needed) + '"><b>' + int(s.winners_needed) + '</b> ' + kday(s.spend_per_day) + '</span>';
      }).join('') + '</div>';
  }

  function plural(n, one, many) { return int(n) + ' ' + (n === 1 ? one : many); }

  function sentence(g) {
    var t = g.new_customer_test || {}, d = g.definition || {}, out = [];
    var close = num(g.winners_live_before_cost_test) - num(g.winners_live);
    if (t.status === 'not_applied') out.push('This count is looser than the definition: the ' + usd(d.max_cost_per_new_customer) + ' new-customer check has no data yet.');
    else if (close > 0) {
      var why = [];
      if (t.failed) why.push(plural(t.failed, 'costs', 'cost') + ' more than ' + usd(d.max_cost_per_new_customer) + ' per new customer');
      if (t.unproven) why.push(plural(t.unproven, 'has', 'have') + ' too few orders to judge');
      out.push('Of the ' + int(close) + ' close: ' + why.join(', ') + '.');
    }
    if (num(g.winners_live)) {
      out.push('Each winner carries about ' + usd(g.winner_spend_per_day_now) + ' a day. The plan needs ' + usd(g.winner_spend_per_day_target) + '.');
      if (g.winners_fading) out.push(plural(g.winners_fading, 'winner is', 'winners are') + ' fading.');
    }
    if (g.winners_switched_off) out.push(plural(g.winners_switched_off, 'more is', 'more are') + ' switched off in Meta and not counted.');
    if (!g.active_check || g.active_check.status !== 'applied') out.push('Ads switched off this week may still be counted.');
    if (t.status === 'stale') out.push('New-customer check is old, last run through ' + day(t.until) + '.');
    return out.join(' ');
  }

  function table(g) {
    var d = g.definition || {}, rows = g.concepts || [];
    return '<details class="wg-more"><summary>See the concepts and the rule</summary>' +
      (rows.length ? '<div class="wg-scroll"><table><thead><tr><th>Concept</th><th>Spend a day</th><th>Total spend</th><th>ROAS</th><th>Cost per new customer</th><th>Result</th></tr></thead><tbody>' +
        rows.map(function (r) {
          return '<tr><td>' + esc(r.concept) + (r.fading ? ' <em>fading</em>' : '') + '</td><td>' + usd(r.spend_7d_per_day) + '</td><td>' + usd(r.lifetime_spend) + '</td><td>' + x(r.lifetime_roas) +
            '</td><td>' + usd(r.cost_per_new_customer) + '</td><td>' + esc(VERDICT[r.new_customer_test] || '—') + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '') +
      '<p>A winner is one concept, counting all its versions, with ' + usd(d.min_lifetime_spend) + ' or more spent at ' + x(d.min_lifetime_roas) + ' or better and an estimated ' + usd(d.max_cost_per_new_customer) +
      ' or less per new customer. It is active if its ads that are on in Meta spent ' + usd(d.live_min_spend_7d) + ' or more in the last 7 days' +
      (g.active_check && g.active_check.status === 'applied' ? ', checked ' + day(String(g.active_check.pulled_at).slice(0, 10)) : '') + '. Spend and ROAS are what Meta reports. ' +
      'The new-customer cost uses Shopify orders tagged with the ad.</p></details>';
  }

  /* today: YYYY-MM-DD, so an old file can never pass as today's number. */
  function html(g, today) {
    if (!g || g.status !== 'ok' || num(g.winners_live) == null || !num(g.winners_needed_goal)) {
      return '<div class="wg-head"><span class="wg-label">Winning Meta ads active now</span></div><p class="wg-say"><b class="wg-big">—</b> The winners count has no data right now.</p>';
    }
    var close = num(g.winners_live_before_cost_test) - num(g.winners_live);
    var old = ageDays(g.as_of, today) > OLD_AFTER_DAYS;
    return '<div class="wg-head"><span class="wg-label">Winning Meta ads active now</span><span class="wg-date' + (old ? ' wg-old' : '') + '">' + (old ? 'Old data, ' : '') + 'through ' + day(g.as_of) + '</span></div>' +
      '<div class="wg-body"><div class="wg-num"><span class="wg-big">' + int(g.winners_live) + '</span><span class="wg-of">of ' + int(g.winners_needed_step) + ' for ' + kday(g.step_spend_per_day) + ' a day<br>of ' +
      int(g.winners_needed_goal) + ' for ' + kday(g.goal_spend_per_day) + ' a day</span></div>' +
      (close > 0 ? '<div class="wg-num wg-num2"><span class="wg-big">' + int(close) + '</span><span class="wg-of"><i class="wg-close wg-sw" aria-hidden="true"></i>active and close:<br>pass on spend and ROAS</span></div>' : '') + bar(g) + '</div>' +
      '<p class="wg-say">' + esc(sentence(g)) + '</p>' + table(g);
  }

  var CSS = [
    '#winners-gauge{display:none;max-width:1400px;margin:10px auto;padding:14px;background:#15192b;border:1px solid #2c344c;border-radius:12px;font:13px/1.45 var(--font-body);font-variant-numeric:tabular-nums;color:var(--text)}',
    'body.reports-active #winners-gauge{display:block}',
    '#winners-gauge .wg-head{display:flex;justify-content:space-between;gap:12px;align-items:baseline}',
    '#winners-gauge .wg-label{color:#53e0eb;font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase}',
    '#winners-gauge .wg-date{font-size:12px;color:#aab7d0;white-space:nowrap}#winners-gauge .wg-old{color:#ffc074;font-weight:700}',
    '#winners-gauge .wg-body{display:flex;align-items:center;gap:28px;margin-top:4px}',
    '#winners-gauge .wg-num{display:flex;align-items:center;gap:12px;flex:none}',
    '#winners-gauge .wg-big{font-size:44px;line-height:1.1;font-weight:700;letter-spacing:-.04em}',
    '#winners-gauge .wg-num2 .wg-big{font-size:28px}',
    '#winners-gauge .wg-of{font-size:13px;color:#aab7d0;white-space:nowrap}',
    '#winners-gauge .wg-bar{position:relative;flex:1;min-width:0;padding-bottom:24px;margin-top:8px}',
    '#winners-gauge .wg-track{display:flex;gap:2px;height:14px;border-radius:4px;background:#30394e;overflow:hidden}',
    '#winners-gauge .wg-track i{display:block;height:100%}#winners-gauge .wg-live{background:#50e1a4}',
    '#winners-gauge .wg-close{background:repeating-linear-gradient(135deg,#ffc074 0 3px,#6b5538 3px 7px)}',
    '#winners-gauge .wg-sw{display:inline-block;width:14px;height:10px;border-radius:2px;margin-right:7px}',
    '#winners-gauge .wg-tick{position:absolute;top:0;padding-top:18px;transform:translateX(-50%);font-size:11px;color:#aab7d0;white-space:nowrap}',
    '#winners-gauge .wg-tick::before{content:"";position:absolute;left:50%;top:-3px;height:20px;border-left:1px solid #6f7d99}',
    '#winners-gauge .wg-key{color:var(--text)}#winners-gauge .wg-key::before{border-left:2px solid #fff}',
    '#winners-gauge .wg-end{transform:translateX(-100%)}#winners-gauge .wg-end::before{left:auto;right:0}',
    '#winners-gauge .wg-say{margin:6px 0 0}',
    '#winners-gauge .wg-more{margin-top:6px;color:#aab7d0}#winners-gauge summary{cursor:pointer;color:#53e0eb;font-size:12px;padding:4px 0}',
    '#winners-gauge .wg-more p{margin:8px 0 0;max-width:90ch}#winners-gauge .wg-scroll{overflow-x:auto}',
    '#winners-gauge table{width:100%;border-collapse:collapse;font:inherit;margin:4px 0 0}',
    '#winners-gauge :is(th,td){padding:6px 8px;text-align:right;font:inherit;border:0;border-bottom:1px solid #2c344c;background:none;white-space:nowrap;text-transform:none;letter-spacing:0}',
    '#winners-gauge td{color:var(--text)}#winners-gauge th{color:#aab7d0;font-size:12px}#winners-gauge :is(th,td):first-child{text-align:left;padding-left:0;white-space:normal;min-width:150px}',
    '#winners-gauge em{color:#ffc074;font-style:normal}',
    '@media (max-width:700px){#winners-gauge .wg-body{flex-direction:column;align-items:stretch;gap:8px}#winners-gauge .wg-tick:not(.wg-key){font-size:0}}'
  ].join('\n');

  var box = null;

  /* Directly above the Ad breakdown (David 12/29). report_quality_module.js
     redraws that panel, so it calls place() after each redraw to put this same
     box back. Without the panel the box sits under the tabs. */
  function place() {
    if (!box) return;
    var ads = document.getElementById('ep-ads'), tabs = document.querySelector('.tabs');
    if (ads) { if (box.nextElementSibling !== ads) ads.parentNode.insertBefore(box, ads); }
    else if (tabs && tabs.nextElementSibling !== box) tabs.parentNode.insertBefore(box, tabs.nextSibling);
  }

  function mount() {
    if (box || !document.querySelector('.tabs')) return;
    var st = document.createElement('style'); st.id = 'wg-module-css'; st.textContent = CSS; document.head.appendChild(st);
    box = document.createElement('section'); box.id = 'winners-gauge'; box.setAttribute('aria-label', 'Winning Meta ads live vs needed');
    place();
    var today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    fetch(FEED, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      .then(function (g) { box.innerHTML = html(g, today); });
  }

  var api = { FEED: FEED, html: html, place: place };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WinnersGauge = api;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
  }
})(typeof window !== 'undefined' ? window : globalThis);
