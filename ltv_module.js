/* =====================================================================
   COLDEST · LTV & CAC — second tab + front-page block (David 12/29)
   ---------------------------------------------------------------------
   "Review the LTV dashboard. Make that second tab." "LTV 365 on the front
   page, next to the new customer acquisition costs." "Not just 365-day but
   all-time."

   Draws ads_throttle/ltv.json (ltv.v1) as the data repo built it
   (davidstarkk/coldest-cfo-dashboard, cfo_backend/ltv.py). No LTV, CAC or
   ratio is worked out here; a value the feed does not carry is a dash,
   never $0. Replaces the template's renderLTV(), whose LTV_MODEL stopped
   on 2026-05-14 and printed a $0 CAC.
   ===================================================================== */
(function (root) {
  'use strict';

  var FEED = 'ads_throttle/ltv.json';
  var OLD_AFTER_DAYS = 35;   // refreshed monthly (David 12/29)
  var WINDOWS = [['d0', 'First order'], ['d30', '30 days'], ['d60', '60 days'], ['d90', '90 days'], ['d180', '180 days'], ['d365', '365 days']];
  var LINES = [['meta_google_cac', 'Cost per new customer (Meta + Google)', '#d08a2e'], ['d90', '90-day LTV', '#00a5bb']];

  function num(v) { if (v == null || v === '') return null; var n = Number(v); return Number.isFinite(n) ? n : null; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; });
  }
  function usd(v) { var n = num(v); return n == null ? '—' : '$' + Math.round(n).toLocaleString('en-US'); }
  function int(v) { var n = num(v); return n == null ? '—' : Math.round(n).toLocaleString('en-US'); }
  function x(v) { var n = num(v); return n == null ? '—' : n.toFixed(2) + 'x'; }
  function cents(v) { var n = num(v); return n == null ? '—' : '$' + n.toFixed(2); }
  function when(d, opts) { var t = d ? new Date(d + 'T00:00:00Z') : null; return t && !isNaN(t) ? t.toLocaleDateString('en-US', Object.assign({ timeZone: 'UTC' }, opts)) : '—'; }
  function day(d) { return when(d, { month: 'short', day: 'numeric' }); }
  function month(m) { return when(m + '-01', { month: 'short', year: 'numeric' }); }
  function ageDays(asOf, today) { return Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(asOf + 'T00:00:00Z')) / 864e5); }
  function usable(g) { return !!(g && g.schema === 'ltv.v1' && g.as_of && g.ltv && g.cac); }

  function stamp(g, today) {
    var old = ageDays(g.as_of, today) > OLD_AFTER_DAYS;
    return '<span class="lv-date' + (old ? ' lv-old' : '') + '">' + (old ? 'Old data, ' : '') + 'through ' + day(g.as_of) + '</span>';
  }

  function tiles(g) {
    var c = g.cac.d90 || {}, c30 = g.cac.d30 || {}, y = g.ltv.d365 || {}, a = g.all_time || {}, back = num(y.contribution_to_cac);
    function tile(label, value, sub, cls) {
      return '<div class="lv-tile"><span class="lv-name">' + label + '</span><b class="lv-big' + (cls ? ' ' + cls : '') + '">' + value + '</b><span class="lv-sub">' + sub + '</span></div>';
    }
    return '<div class="lv-tiles">' +
      tile('Cost per new customer', usd(c.cac), 'All Shopify ads, last 90 days. Last 30 days: ' + usd(c30.cac)) +
      tile('LTV, 365 days', usd(y.net), int(y.customers) + ' customers, in their first year') +
      tile('LTV, all time', usd(a.net), 'The same ' + int(a.customers) + ' customers, to date') +
      tile('Earned back in a year', back == null ? '—' : cents(back), 'Per $1 of ads, after product, shipping and fees', back == null ? '' : back >= 1 ? 'lv-good' : 'lv-warn') + '</div>';
  }

  /* Front page, inside the Executive Pulse panel. */
  function blockHtml(g, today) {
    if (!usable(g)) return '<div class="lv-head"><span class="lv-label">Customer value vs cost</span></div><p class="lv-sub">LTV and customer cost have no data right now.</p>';
    return '<div class="lv-head"><span class="lv-label">Customer value vs cost</span>' + stamp(g, today) + '</div>' + tiles(g) +
      '<button type="button" class="lv-open">See 30, 60, 90 and 365 days</button>';
  }

  function table(head, rows, label) {
    return '<div class="lv-scroll"><table aria-label="' + label + '"><thead><tr>' + head.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr>' + r.map(function (v) { return '<td>' + v + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }

  function payback(g) {
    var rows = WINDOWS.filter(function (w) { return g.ltv[w[0]]; }).map(function (w) { return [w[1], g.ltv[w[0]]]; });
    if (g.all_time) rows.push(['All time', g.all_time]);
    return table(['Time since first order', 'LTV (sales)', 'Left after costs', 'LTV to CAC', 'Customers measured'], rows.map(function (r) {
      return [r[0], '<b>' + usd(r[1].net) + '</b>', usd(r[1].contribution), x(r[1].ltv_to_cac), int(r[1].customers)];
    }), 'LTV by time since first order');
  }

  function points(g) {
    return (g.cohorts || []).filter(function (c) { return !c.partial && LINES.some(function (l) { return num(c[l[0]]) != null; }); });
  }

  function readout(c) {
    return '<b>' + month(c.month) + '</b>' + LINES.map(function (l) {
      return '<span><i style="background:' + l[2] + '"></i>' + l[1] + ' <b>' + (num(c[l[0]]) == null ? 'not old enough yet' : usd(c[l[0]])) + '</b></span>';
    }).join('');
  }

  function chart(g) {
    var ps = points(g);
    if (ps.length < 2) return '';
    var W = 900, H = 260, L = 64, R = 12, T = 12, B = 28, step = 50;
    var max = Math.ceil(Math.max.apply(null, ps.map(function (c) { return Math.max(num(c.d90) || 0, num(c.meta_google_cac) || 0); })) / step) * step;
    function px(i) { return +(L + i * (W - L - R) / (ps.length - 1)).toFixed(1); }
    function py(v) { return +(T + (H - T - B) * (1 - v / max)).toFixed(1); }
    var grid = '', every = Math.ceil(ps.length / 6);
    for (var v = 0; v <= max; v += step) grid += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + py(v) + '" y2="' + py(v) + '"/><text x="' + (L - 8) + '" y="' + (py(v) + 4) + '" text-anchor="end">$' + v + '</text>';
    ps.forEach(function (c, i) { if (i % every === 0) grid += '<text' + (i / every % 2 ? ' class="lv-alt"' : '') + ' x="' + px(i) + '" y="' + (H - 6) + '" text-anchor="' + (i ? 'middle' : 'start') + '">' + when(c.month + '-01', { month: 'short', year: '2-digit' }) + '</text>'; });
    var lines = LINES.map(function (l) {
      var d = '', pen = false;   // a month without a value breaks the line
      ps.forEach(function (c, i) { var n = num(c[l[0]]); if (n == null) { pen = false; return; } d += (pen ? 'L' : 'M') + px(i) + ' ' + py(n); pen = true; });
      return '<path d="' + d + '" stroke="' + l[2] + '"/>';
    }).join('');
    var w = (W - L - R) / (ps.length - 1);
    return '<h3>What a new customer costs, and what they spend in 90 days</h3><div class="lv-read" aria-live="polite">' + readout(ps[ps.length - 1]) + '</div>' +
      '<svg class="lv-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Cost per new customer and 90-day LTV by month of first order. The same numbers are in the table below.">' +
      '<g class="lv-grid">' + grid + '</g><line class="lv-cross" y1="' + T + '" y2="' + (H - B) + '" x1="' + px(ps.length - 1) + '" x2="' + px(ps.length - 1) + '"/><g class="lv-lines">' + lines + '</g>' +
      ps.map(function (c, i) { return '<rect data-i="' + i + '" data-x="' + px(i) + '" x="' + (px(i) - w / 2) + '" y="0" width="' + w + '" height="' + H + '"/>'; }).join('') + '</svg>';
  }

  function cohorts(g) {
    return '<h3>By month of first order</h3>' + table(['First order in', 'New customers', 'Meta + Google cost', 'All-ads cost', '30 days', '60 days', '90 days', '180 days', '365 days'],
      (g.cohorts || []).slice().reverse().map(function (c) {
        return [month(c.month) + (c.partial ? ' <small>so far</small>' : ''), int(c.customers), usd(c.meta_google_cac), usd(c.blended_cac), usd(c.d30), usd(c.d60), usd(c.d90), usd(c.d180), usd(c.d365)];
      }), 'LTV and cost by month of first order') +
      '<p class="lv-sub">A dash under a day count means the month is not old enough yet. All-ads cost starts in October 2026, when daily spend for every platform was first recorded.</p>';
  }

  function years(g) {
    var a = g.all_time, f = (g.ltv.d365 || {}).first_orders || [];
    if (!a || !(a.by_year || []).length) return '';
    var every = a.every_customer, rows = a.by_year.map(function (r) { return [r.year, r]; });
    if (every) rows.push(['Every customer', every]);
    return '<h3>Spend to date by year of first order</h3>' + table(['First order in', 'Customers', 'LTV so far', 'Orders each'], rows.map(function (r) {
      return [r[0], int(r[1].customers), usd(r[1].net), num(r[1].orders_per_customer) == null ? '—' : num(r[1].orders_per_customer).toFixed(2)];
    }), 'Spend to date by year of first order') +
      '<p class="lv-sub">All-time LTV above follows the same customers as the 365-day figure, first orders from ' + when(f[0], { month: 'short', year: 'numeric' }) + ' to ' + when(f[1], { month: 'short', year: 'numeric' }) + '. This table covers everyone else too, including customers who only just started.</p>';
  }

  function method(g) {
    var c = g.cac.d90 || {}, m = g.margin || {}, y = (g.ltv.d365 || {}).first_orders || [];
    return '<details class="lv-more"><summary>How this is measured</summary><ul>' +
      '<li>LTV is Shopify sales after discounts and returns, before shipping and tax, counted in exact days from the first order. TikTok Shop is left out.</li>' +
      '<li>The 365-day and all-time figures cover first orders from ' + when(y[0], { month: 'short', day: 'numeric', year: 'numeric' }) + ' to ' + when(y[1], { month: 'short', day: 'numeric', year: 'numeric' }) + '.</li>' +
      '<li>Cost per new customer is ' + usd(c.ad_spend) + ' of ads divided by ' + int(c.new_customers) + ' new customers, on ' + int(c.days_used) + ' of the last ' + int(c.days) + ' days. Days with a missing platform are left out. Meta alone is ' + usd(c.meta_only) + '.</li>' +
      '<li>Every ad dollar is charged to new customers, although ads also bring back old ones. That makes this the strict read.</li>' +
      '<li>Left after costs uses a ' + (num(m.contribution_margin_pct) == null ? '—' : num(m.contribution_margin_pct).toFixed(1) + '%') + ' margin after product, shipping and payment fees, before ads and overhead. ' +
      (num(m.cogs_on_fallback_pct) == null ? '' : num(m.cogs_on_fallback_pct).toFixed(0) + '% of the product cost is an estimate. ') + 'It is also the most we can pay for a customer and break even by that day.</li></ul></details>';
  }

  function tabHtml(g, today) {
    if (!usable(g)) return '<div class="lv-tab"><h2>LTV and customer cost</h2><p>There is no data right now. Nothing is shown rather than an old or guessed number.</p></div>';
    return '<div class="lv-tab"><div class="lv-head"><h2>LTV and customer cost</h2>' + stamp(g, today) + '</div>' + tiles(g) + payback(g) + chart(g) + cohorts(g) + years(g) + method(g) + '</div>';
  }

  var S = ':is(#ltv-block,#tab-ltv)';
  var CSS = [
    '.tabs .tab[data-tab="reports"]{order:-2}.tabs .tab[data-tab="ltv"]{order:-1}',
    '#ltv-block,#tab-ltv .lv-tab{padding:14px;background:#15192b;border:1px solid #2c344c;border-radius:12px;font:13px/1.45 var(--font-body);font-variant-numeric:tabular-nums;color:var(--text)}',
    '#ltv-block{display:none;margin:10px 0}body.reports-active #ltv-block{display:block}#tab-ltv .lv-tab{max-width:1400px;margin:0 auto;padding:20px}',
    S + ' .lv-head{display:flex;justify-content:space-between;gap:12px;align-items:baseline}',
    S + ' .lv-label{color:#53e0eb;font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase}',
    S + ' .lv-date,' + S + ' .lv-sub{font-size:12px;color:#aab7d0}' + S + ' .lv-date{white-space:nowrap}' + S + ' .lv-old{color:#ffc074;font-weight:700}',
    S + ' .lv-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin-top:8px}',
    S + ' .lv-tile{display:flex;flex-direction:column;min-width:0}' + S + ' .lv-name{font-weight:600}',
    S + ' .lv-big{font-size:32px;line-height:1.2;font-weight:700;letter-spacing:-.03em}' + S + ' .lv-good{color:#50e1a4}' + S + ' .lv-warn{color:#ffc074}',
    '#ltv-block .lv-open{margin-top:8px;padding:4px 0;border:0;background:none;color:#53e0eb;font:inherit;font-size:12px;cursor:pointer}',
    '#tab-ltv h2{font-size:20px;margin:0}#tab-ltv h3{font-size:15px;margin:28px 0 6px}#tab-ltv p{max-width:90ch;margin:8px 0 0}',
    '#tab-ltv .lv-scroll{overflow-x:auto;margin-top:6px}#tab-ltv h2~.lv-scroll,#tab-ltv .lv-tiles+.lv-scroll{margin-top:20px}',
    '#tab-ltv table{width:100%;border-collapse:collapse;font:inherit;margin:0}',
    '#tab-ltv :is(th,td){padding:7px 10px;text-align:right;font:inherit;border:0;border-bottom:1px solid #2c344c;background:none;white-space:nowrap;text-transform:none;letter-spacing:0}',
    '#tab-ltv td{color:var(--text)}#tab-ltv td b{font-weight:700}#tab-ltv th{color:#aab7d0;font-size:12px}#tab-ltv :is(th,td):first-child{text-align:left;padding-left:0}#tab-ltv small{color:#aab7d0}',
    '#tab-ltv .lv-read{display:flex;flex-wrap:wrap;gap:4px 20px}#tab-ltv .lv-read i{display:inline-block;width:14px;height:3px;border-radius:2px;margin-right:6px;vertical-align:middle}',
    '#tab-ltv .lv-chart{display:block;width:100%;height:auto;margin-top:8px}#tab-ltv .lv-grid line{stroke:#2c344c}#tab-ltv .lv-grid text{fill:#aab7d0;font-size:12px}',
    '#tab-ltv .lv-lines path{fill:none;stroke-width:2;stroke-linejoin:round}#tab-ltv .lv-cross{stroke:#6f7d99}#tab-ltv .lv-chart rect{fill:transparent}',
    '#tab-ltv .lv-more{margin-top:24px;color:#aab7d0}#tab-ltv summary{cursor:pointer;color:#53e0eb}#tab-ltv ul{margin:8px 0 0;padding-left:18px;max-width:95ch}#tab-ltv li{margin:4px 0}',
    '@media(max-width:700px){' + S + ' .lv-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}' + S + ' .lv-big{font-size:28px}#tab-ltv .lv-tab{padding:14px}#tab-ltv .lv-grid text{font-size:24px}#tab-ltv .lv-alt{display:none}#tab-ltv th{white-space:normal;vertical-align:bottom}#tab-ltv :is(th,td){padding:7px 6px}#tab-ltv .lv-lines path{stroke-width:4}}'
  ].join('\n');

  var box = null, data, loaded = false;
  function now() { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); }

  /* Right under the headline numbers. report_quality_module.js redraws that
     panel, so it calls place() after each redraw to put this same box back. */
  function place() {
    if (!box) return;
    var hero = document.querySelector('#executive-pulse .ep-hero'), tabs = document.querySelector('.tabs');
    var after = hero || tabs;
    if (after && after.nextElementSibling !== box) after.parentNode.insertBefore(box, after.nextSibling);
  }

  function draw() {
    if (!loaded) return;
    if (box) {
      box.innerHTML = blockHtml(data, now());
      var open = box.querySelector('.lv-open');
      if (open) open.onclick = function () { var t = document.querySelector('.tabs .tab[data-tab="ltv"]'); if (t) { t.click(); root.scrollTo(0, 0); } };
    }
    var tab = document.getElementById('tab-ltv');
    if (!tab) return;
    tab.innerHTML = tabHtml(data, now());
    var svg = tab.querySelector('.lv-chart'), ps = usable(data) ? points(data) : [];
    if (svg) svg.onpointermove = svg.onpointerdown = function (e) {
      var i = e.target.dataset && e.target.dataset.i;
      if (i == null) return;
      tab.querySelector('.lv-read').innerHTML = readout(ps[i]);
      var cross = svg.querySelector('.lv-cross'); cross.setAttribute('x1', e.target.dataset.x); cross.setAttribute('x2', e.target.dataset.x);
    };
  }

  function mount() {
    if (box || !document.querySelector('.tabs')) return;
    var st = document.createElement('style'); st.id = 'lv-module-css'; st.textContent = CSS; document.head.appendChild(st);
    var t = document.querySelector('.tabs .tab[data-tab="ltv"]'); if (t) t.textContent = 'LTV & CAC';
    box = document.createElement('section'); box.id = 'ltv-block'; box.setAttribute('aria-label', 'Customer value vs cost');
    place();
    fetch(FEED, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      .then(function (g) { data = g; loaded = true; draw(); });
  }

  var api = { FEED: FEED, blockHtml: blockHtml, tabHtml: tabHtml, place: place };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LtvCac = api;
  if (typeof document !== 'undefined') {
    root.renderLTV = draw;   // index.html calls renderLTV() when the tab opens
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
  }
})(typeof window !== 'undefined' ? window : globalThis);
