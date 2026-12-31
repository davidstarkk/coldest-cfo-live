/* =====================================================================
   COLDEST · NEW CUSTOMERS — ad spend to new customers, day by day
   ---------------------------------------------------------------------
   David 12/31: "tracking how many new customers we're getting daily versus
   how much we're spending ... in a flow visual manner. I want to see my
   spend-to-new-customer rate. This needs to be a number we measure."

   A tab plus a one-row flow on the front page. Draws `cac` and `daily` from
   ads_throttle/ltv.json as the data repo built them (cfo_backend/ltv.py,
   the only place blended cost per new customer is worked out). No rate is
   computed here; a missing value is a dash or a gap, never $0. The ad
   review page draws the same file.
   ===================================================================== */
(function (root) {
  'use strict';

  var FEED = 'ads_throttle/ltv.json';
  var OLD_AFTER_DAYS = 3;   // refreshed daily
  var WINDOWS = [['d7', '7 days'], ['d30', '30 days'], ['d90', '90 days']];
  var SPEND = '#3987e5', PEOPLE = '#199e70', COST = '#d08a2e';

  function num(v) { if (v == null || v === '') return null; var n = Number(v); return Number.isFinite(n) ? n : null; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function usd(v) { var n = num(v); return n == null ? '—' : '$' + Math.round(n).toLocaleString('en-US'); }
  function int(v) { var n = num(v); return n == null ? '—' : Math.round(n).toLocaleString('en-US'); }
  function when(d, o) { var t = d ? new Date(d + 'T00:00:00Z') : null; return t && !isNaN(t) ? t.toLocaleDateString('en-US', Object.assign({ timeZone: 'UTC' }, o)) : '—'; }
  function day(d) { return when(d, { month: 'short', day: 'numeric' }); }
  function ageDays(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5); }
  function usable(g) { return !!(g && g.schema === 'ltv.v1' && g.as_of && g.cac && g.cac.d7 && (g.daily || []).length); }
  function rowsOf(g) {
    return g.daily.map(function (r) { var o = {}; g.daily_columns.forEach(function (c, i) { o[c] = r[i]; }); return o; });
  }

  function stamp(g, today) {
    var old = ageDays(g.as_of, today) > OLD_AFTER_DAYS;
    return '<span class="nc-date' + (old ? ' nc-old' : '') + '">' + (old ? 'Old data, ' : '') + 'through ' + day(g.as_of) + '</span>';
  }

  /* Only the 7-day window has the week before it to compare with. */
  function trend(g, key) {
    var now = num((g.cac[key] || {}).cac), before = num((g.cac.d7_before || {}).cac);
    if (key !== 'd7' || now == null || before == null) return '';
    var up = Math.round(now) > Math.round(before), same = Math.round(now) === Math.round(before);
    return '<span class="nc-trend ' + (same ? '' : up ? 'nc-warn' : 'nc-good') + '">' + (same ? 'Same as' : up ? '▲ Up from' : '▼ Down from') + ' ' + usd(before) + ' the week before</span>';
  }

  /* Meta and every other platform run into one spend figure, that buys the new
     customers, and one divided by the other is the rate. The spend ribbon
     splits by the feed's two spend figures. */
  function flowHtml(g, key, small) {
    var w = g.cac[key] || {}, meta = num(w.meta_spend), other = num(w.other_spend), split = meta != null && other != null && meta + other > 0;
    var share = split ? Math.max(6, Math.min(94, meta / (meta + other) * 100)) : 100;
    function box(cls, label, value, sub) {
      return '<div class="nc-box ' + cls + '"><span class="nc-name">' + label + '</span><b class="nc-big">' + value + '</b>' + (sub || '') + '</div>';
    }
    function link(from, to) { return '<svg class="nc-link" viewBox="0 0 40 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="nc-' + key + from + (small ? 's' : '') + '"><stop stop-color="' + from + '"/><stop offset="1" stop-color="' + to + '"/></linearGradient></defs><path fill="url(#nc-' + key + from + (small ? 's' : '') + ')" d="M0 0C20 0 20 22 40 22V78C20 78 20 100 0 100Z"/></svg>'; }
    var sources = '', merge = '';
    if (split && !small) {
      var y = Math.max(30, Math.min(70, share)), m = 1;   // left edge: room for a label. Right edge: the true share.
      sources = '<div class="nc-src"><div style="flex-grow:' + y + '"><span>Meta</span><b>' + usd(meta) + '</b></div><div class="nc-rest" style="flex-grow:' + (100 - y) + '"><span>All other ads</span><b>' + usd(other) + '</b></div></div>';
      merge = '<svg class="nc-link nc-merge" viewBox="0 0 40 100" preserveAspectRatio="none" aria-hidden="true"><path fill="' + SPEND + '" fill-opacity=".55" d="M0 0H40V' + share + 'C20 ' + share + ' 20 ' + (y - m) + ' 0 ' + (y - m) + 'Z"/><path fill="' + SPEND + '" fill-opacity=".28" d="M0 ' + (y + m) + 'C20 ' + (y + m) + ' 20 ' + share + ' 40 ' + share + 'V100H0Z"/></svg>';
    }
    return '<div class="nc-flow' + (small ? ' nc-small' : '') + (split && !small ? '' : ' nc-nosrc') + '">' + sources + merge +
      box('nc-spend', 'Ad spend', usd(w.ad_spend), '<span class="nc-sub">' + (small ? 'All Shopify ads, 7 days' : 'All Shopify ads') + '</span>') + link(SPEND, PEOPLE) +
      box('nc-people', 'New customers', int(w.new_customers), '<span class="nc-sub">First order ever</span>') + link(PEOPLE, COST) +
      box('nc-cost', 'Cost per new customer', usd(w.cac), (trend(g, key) || '<span class="nc-sub">Spend ÷ new customers</span>') + (small ? '' : '<span class="nc-sub">Meta spend only: ' + usd(w.meta_only) + '</span>')) + '</div>';
  }

  function gaps(w) {
    var out = [], late = Object.keys(w.not_counted || {}), left = num(w.days) - num(w.days_used);
    if (num(w.cac) == null) return '<p class="nc-sub">Too many days are missing spend to give a rate for this period.</p>';
    if (left) out.push(left + (left === 1 ? ' day is' : ' days are') + ' left out because Meta or Google spend is missing.');
    if (late.length) out.push('Spend not in yet, so the cost reads slightly low: ' + late.map(function (k) { var n = w.not_counted[k]; return esc(k) + ' (' + n + (n === 1 ? ' day' : ' days') + ')'; }).join(', ') + '.');
    return out.length ? '<p class="nc-sub">' + out.join(' ') + '</p>' : '';
  }

  /* Front page: the last 7 days in one row. */
  function blockHtml(g, today) {
    if (!usable(g)) return '<div class="nc-head"><span class="nc-label">Ad spend to new customers</span></div><p class="nc-sub">There is no daily new-customer data right now.</p>';
    return '<div class="nc-head"><span class="nc-label">Ad spend to new customers, last 7 days</span>' + stamp(g, today) + '</div>' + flowHtml(g, 'd7', true) + '<button type="button" class="nc-open">See every day</button>';
  }

  function nice(max, parts) {
    var raw = max / parts, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), m = [1, 2, 2.5, 5, 10].filter(function (k) { return k * p >= raw; })[0];
    return m * p;
  }

  function readout(r) {
    return '<b>' + when(r.day, { weekday: 'short', month: 'short', day: 'numeric' }) + '</b><span>Ad spend <b>' + usd(r.ad_spend) + '</b></span><span>New customers <b>' + int(r.new_customers) + '</b></span><span>That day <b>' + usd(r.cac) + '</b> each</span><span>7 days to then <b>' + usd(r.cac_7d) + '</b> each</span>';
  }

  /* Three charts, one date axis. Two scales never share a chart. */
  function chartsHtml(g, key, W) {
    var rows = rowsOf(g), n = rows.length, L = 52, R = 6, H = 118, T = 8, GAP = 34, since = (g.cac[key] || {}).since;
    var step = (W - L - R) / n, bar = step - (step > 6 ? 2 : 1);
    function cx(i) { return +(L + step * (i + .5)).toFixed(1); }
    function panel(top, title, vals, fmt) {
      var max = Math.max.apply(null, vals.map(function (v) { return num(v) || 0; })), s = nice(max || 1, 3), hi = Math.ceil(max / s) * s || s, out = '';
      function y(v) { return +(top + T + (H - T) * (1 - v / hi)).toFixed(1); }
      for (var v = 0; v <= hi + 1e-6; v += s) out += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + fmt(v) + '</text>';
      return { y: y, html: '<g class="nc-grid">' + out + '</g><text class="nc-title" x="0" y="' + (top - 8) + '">' + title + '</text>' };
    }
    function bars(p, col, color) {
      return rows.map(function (r, i) {
        var v = num(r[col]); if (!v) return '';
        var top = p.y(v), h = p.y(0) - top, k = Math.min(4, bar / 2, h), x = cx(i) - bar / 2;
        return '<path fill="' + color + '"' + (r.day < since ? ' opacity=".4"' : '') + ' d="M' + x.toFixed(1) + ' ' + p.y(0) + 'v' + (k - h).toFixed(1) + 'q0 ' + -k + ' ' + k + ' ' + -k + 'h' + (bar - 2 * k).toFixed(1) + 'q' + k + ' 0 ' + k + ' ' + k + 'v' + (h - k).toFixed(1) + 'z"/>';
      }).join('');
    }
    var tops = [24, 24 + H + GAP, 24 + 2 * (H + GAP)], total = tops[2] + H + 24;
    function kd(v) { return v >= 1000 ? '$' + +(v / 1000).toFixed(1) + 'k' : '$' + v; }
    var a = panel(tops[0], 'Ad spend a day', rows.map(function (r) { return r.ad_spend; }), kd);
    var b = panel(tops[1], 'New customers a day', rows.map(function (r) { return r.new_customers; }), int);
    var c = panel(tops[2], W > 600 ? 'Cost per new customer (line: 7 days pooled, dots: each day)' : 'Cost each (line: 7 days, dots: daily)', rows.map(function (r) { return Math.max(num(r.cac) || 0, num(r.cac_7d) || 0); }), kd);
    var line = '', pen = false, dots = '', months = '';
    rows.forEach(function (r, i) {
      var v = num(r.cac_7d);
      if (v == null) pen = false; else { line += (pen ? 'L' : 'M') + cx(i) + ' ' + c.y(v); pen = true; }
      if (num(r.cac) != null) dots += '<circle cx="' + cx(i) + '" cy="' + c.y(r.cac) + '" r="2"/>';
      if (i === 0 || r.day.slice(8) === '01' || (r.day.slice(8) === '15' && W > 600)) { if (i > n - 3 || (i && i * step < 48)) return; months += '<text x="' + cx(i) + '" y="' + (total - 4) + '" text-anchor="' + (i ? 'middle' : 'start') + '">' + day(r.day) + '</text>'; }
    });
    var last = cx(n - 1);
    return '<h3>Day by day</h3><div class="nc-read" aria-live="polite">' + readout(rows[n - 1]) + '</div>' +
      '<svg class="nc-chart" width="' + W + '" height="' + total + '" viewBox="0 0 ' + W + ' ' + total + '" role="img" aria-label="Ad spend, new customers and cost per new customer for each day. The same numbers are in the table below.">' +
      a.html + bars(a, 'ad_spend', SPEND) + b.html + bars(b, 'new_customers', PEOPLE) + c.html + '<g class="nc-dots">' + dots + '</g><path class="nc-line" d="' + line + '"/><g class="nc-grid">' + months + '</g>' +
      '<line class="nc-cross" y1="20" y2="' + (total - 20) + '" x1="' + last + '" x2="' + last + '"/>' +
      rows.map(function (r, i) { return '<rect data-i="' + i + '" x="' + (cx(i) - step / 2).toFixed(1) + '" y="0" width="' + step.toFixed(2) + '" height="' + total + '"/>'; }).join('') + '</svg>';
  }

  function tableHtml(g) {
    return '<details class="nc-more"><summary>Every day as a table</summary><div class="nc-scroll"><table aria-label="Ad spend and new customers by day"><thead><tr><th>Day</th><th>Ad spend</th><th>Meta spend</th><th>New customers</th><th>Cost each</th><th>7-day cost each</th></tr></thead><tbody>' +
      rowsOf(g).reverse().map(function (r) { return '<tr><td>' + day(r.day) + '</td><td>' + usd(r.ad_spend) + '</td><td>' + usd(r.meta_spend) + '</td><td>' + int(r.new_customers) + '</td><td>' + usd(r.cac) + '</td><td>' + usd(r.cac_7d) + '</td></tr>'; }).join('') + '</tbody></table></div></details>';
  }

  function method(g) {
    var t = num(g.target_cost_per_new_customer);
    return '<details class="nc-more"><summary>How this is measured</summary><ul>' +
      '<li>A new customer is someone placing their first Shopify order ever. TikTok Shop, Amazon and Whatnot buyers are not in it.</li>' +
      '<li>Ad spend is every platform that sends people to the Shopify store. Amazon ads and TikTok Shop ads are left out.</li>' +
      '<li>All spend is charged to new customers, although some of it brings back old ones, and some new customers would have come without an ad. Read it as a trend.</li>' +
      '<li>One day is noisy, because people often buy days after they see an ad. The 7-day figure is the one to watch: total spend divided by total new customers.</li>' +
      (t == null ? '' : '<li>The ' + usd(t) + ' limit for winning ads is a different measure. It looks at one Meta ad and only the orders matched to it, so it always reads lower than this.</li>') + '</ul></details>';
  }

  function tabHtml(g, today, key, W) {
    if (!usable(g)) return '<div class="nc-tab"><h2>Ad spend to new customers</h2><p>There is no daily data right now. Nothing is shown rather than an old or guessed number.</p></div>';
    var w = g.cac[key] || {};
    return '<div class="nc-tab"><div class="nc-head"><h2>Ad spend to new customers</h2>' + stamp(g, today) + '</div>' +
      '<div class="nc-pick" role="group" aria-label="Period">' + WINDOWS.map(function (p) { return '<button type="button" data-w="' + p[0] + '" aria-pressed="' + (p[0] === key) + '">' + p[1] + '</button>'; }).join('') + '<span class="nc-sub">' + day(w.since) + ' to ' + day(w.until) + '</span></div>' +
      flowHtml(g, key) + gaps(w) + chartsHtml(g, key, W || 900) + tableHtml(g) + method(g) + '</div>';
  }

  var S = ':is(#nc-block,#tab-new_customers)';
  var CSS = [
    '.tabs .tab[data-tab="new_customers"]{order:-1}',
    '#nc-block,#tab-new_customers .nc-tab{padding:14px;background:#15192b;border:1px solid #2c344c;border-radius:12px;font:13px/1.45 var(--font-body);font-variant-numeric:tabular-nums;color:var(--text)}',
    '#nc-block{display:none;margin:10px 0}body.reports-active #nc-block{display:block}#tab-new_customers .nc-tab{max-width:1400px;margin:0 auto;padding:20px;box-sizing:border-box}',
    S + ' .nc-head{display:flex;justify-content:space-between;gap:12px;align-items:baseline}' + S + ' .nc-label{color:#53e0eb;font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase}',
    S + ' .nc-date,' + S + ' .nc-sub{font-size:12px;color:#aab7d0}' + S + ' .nc-date{white-space:nowrap}' + S + ' .nc-old{color:#ffc074;font-weight:700}' + S + ' p{margin:8px 0 0}',
    S + ' .nc-flow{display:grid;grid-template-columns:minmax(0,.7fr) 44px minmax(0,1fr) 44px minmax(0,1fr) 44px minmax(0,1.25fr);margin-top:12px;min-height:150px}' + S + ' .nc-nosrc{grid-template-columns:minmax(0,1fr) 44px minmax(0,1fr) 44px minmax(0,1.25fr)}' + S + ' .nc-small{min-height:0;margin-top:8px}',
    S + ' .nc-box{display:flex;flex-direction:column;justify-content:center;min-width:0;padding:10px 16px;border-radius:8px;background:color-mix(in srgb,var(--c) 14%,#15192b);border:1px solid var(--c)}' + S + ' .nc-spend{--c:' + SPEND + '}' + S + ' .nc-people{--c:' + PEOPLE + '}' + S + ' .nc-cost{--c:' + COST + '}',
    S + ' .nc-name{font-weight:600}' + S + ' .nc-big{font-size:34px;line-height:1.2;font-weight:700;letter-spacing:-.03em}' + S + ' .nc-small .nc-big{font-size:28px}' + S + ' .nc-trend{font-size:12px;font-weight:600}' + S + ' .nc-warn{color:#ffc074}' + S + ' .nc-good{color:#50e1a4}',
    S + ' .nc-link{display:block;width:100%;height:100%;opacity:.55}' + S + ' .nc-src{display:flex;flex-direction:column;gap:3px;min-width:0}' + S + ' .nc-src div{flex-basis:0;min-height:44px;display:flex;flex-direction:column;justify-content:center;padding:2px 12px;border-radius:8px;background:color-mix(in srgb,' + SPEND + ' 40%,#15192b);line-height:1.3}' + S + ' .nc-src .nc-rest{background:color-mix(in srgb,' + SPEND + ' 20%,#15192b)}' + S + ' .nc-src span{font-size:12px}' + S + ' .nc-src b{font-size:16px}',
    '#nc-block .nc-open{margin-top:8px;padding:4px 0;border:0;background:none;color:#53e0eb;font:inherit;font-size:12px;cursor:pointer}',
    '#tab-new_customers h2{font-size:20px;margin:0}#tab-new_customers h3{font-size:15px;margin:28px 0 6px}#tab-new_customers p{max-width:90ch}',
    '#tab-new_customers .nc-pick{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:12px}#tab-new_customers .nc-pick button{min-height:32px;padding:4px 14px;border:1px solid #2c344c;border-radius:8px;background:none;color:#aab7d0;font:inherit;cursor:pointer}#tab-new_customers .nc-pick button[aria-pressed="true"]{background:#2c344c;color:var(--text);font-weight:700}#tab-new_customers .nc-pick .nc-sub{margin-left:8px}',
    '#tab-new_customers .nc-read{display:flex;flex-wrap:wrap;gap:4px 20px;color:#aab7d0}#tab-new_customers .nc-read b{color:var(--text)}',
    '#tab-new_customers .nc-chart{display:block;max-width:100%;margin-top:10px}#tab-new_customers .nc-grid line{stroke:#2c344c}#tab-new_customers .nc-grid text{fill:#aab7d0;font-size:12px}#tab-new_customers .nc-title{fill:var(--text);font-size:13px;font-weight:600}',
    '#tab-new_customers .nc-line{fill:none;stroke:' + COST + ';stroke-width:2;stroke-linejoin:round}#tab-new_customers .nc-dots{fill:' + COST + ';opacity:.45}#tab-new_customers .nc-cross{stroke:#6f7d99}#tab-new_customers .nc-chart rect{fill:transparent}',
    '#tab-new_customers .nc-more{margin-top:18px;color:#aab7d0}#tab-new_customers summary{cursor:pointer;color:#53e0eb}#tab-new_customers ul{margin:8px 0 0;padding-left:18px;max-width:95ch}#tab-new_customers li{margin:4px 0}',
    '#tab-new_customers .nc-scroll{overflow:auto;max-height:420px;margin-top:6px}#tab-new_customers table{width:100%;border-collapse:collapse;font:inherit;margin:0}#tab-new_customers :is(th,td){padding:6px 10px;text-align:right;font:inherit;border:0;border-bottom:1px solid #2c344c;background:none;white-space:nowrap;text-transform:none;letter-spacing:0;color:var(--text)}#tab-new_customers th{color:#aab7d0;font-size:12px;position:sticky;top:0;background:#15192b}#tab-new_customers :is(th,td):first-child{text-align:left;padding-left:0}',
    /* Phones: the same flow, top to bottom. */
    '@media(max-width:700px){' + S + ' .nc-flow{display:flex;flex-direction:column;min-height:0}' + S + ' .nc-link{width:100%;height:14px;flex:none;clip-path:polygon(38% 0,62% 0,50% 100%);background:#6f7d99}' + S + ' .nc-link path{display:none}' + S + ' .nc-src{flex-direction:row}' + S + ' .nc-src div{min-width:104px}#tab-new_customers .nc-tab{padding:14px}' +
      S + ' .nc-small{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}' + S + ' .nc-small .nc-link{display:none}' + S + ' .nc-small .nc-cost{grid-column:1/-1}' + S + ' .nc-small .nc-box{padding:8px 12px}#tab-new_customers th{white-space:normal;vertical-align:bottom}#tab-new_customers :is(th,td){padding:6px}}'
  ].join('\n');

  var box = null, pane = null, data, loaded = false, picked = 'd7';
  function now() { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); }

  /* report_quality_module.js calls place() after it redraws the headline panel. */
  function place() {
    if (!box) return;
    var after = document.querySelector('#executive-pulse .ep-hero') || document.querySelector('.tabs');
    if (after && after.nextElementSibling !== box) after.parentNode.insertBefore(box, after.nextSibling);
  }

  function drawTab() {
    if (!pane || !loaded || !pane.classList.contains('active')) return;   // width is 0 while hidden
    var inner = Math.min(1400, pane.clientWidth) - (root.innerWidth <= 700 ? 30 : 42);
    pane.innerHTML = tabHtml(data, now(), picked, Math.max(280, inner));
    Array.prototype.forEach.call(pane.querySelectorAll('.nc-pick button'), function (b) {
      b.onclick = function () { picked = b.dataset.w; drawTab(); pane.querySelector('[data-w="' + picked + '"]').focus(); };
    });
    var svg = pane.querySelector('.nc-chart'); if (!svg) return;
    var rows = rowsOf(data), cross = svg.querySelector('.nc-cross'), read = pane.querySelector('.nc-read');
    svg.onpointermove = svg.onpointerdown = function (e) {
      var t = e.target, i = t.dataset && t.dataset.i; if (i == null) return;
      var x = Number(t.getAttribute('x')) + Number(t.getAttribute('width')) / 2;
      read.innerHTML = readout(rows[i]); cross.setAttribute('x1', x); cross.setAttribute('x2', x);
    };
  }

  function drawBlock() {
    if (!box || !loaded) return;
    box.innerHTML = blockHtml(data, now());
    var open = box.querySelector('.nc-open');
    if (open) open.onclick = function () { document.querySelector('.tabs .tab[data-tab="new_customers"]').click(); root.scrollTo(0, 0); };
  }

  function mount() {
    var tabs = document.querySelector('.tabs'), host = document.getElementById('tab-ltv');
    if (box || !tabs || !host) return;
    var st = document.createElement('style'); st.id = 'nc-module-css'; st.textContent = CSS; document.head.appendChild(st);
    var btn = document.createElement('div'); btn.className = 'tab'; btn.dataset.tab = 'new_customers'; btn.textContent = 'NEW CUSTOMERS';
    var ltv = tabs.querySelector('[data-tab="ltv"]'); tabs.insertBefore(btn, ltv ? ltv.nextSibling : null);   // LTV stays the second tab (David 12/29)
    pane = document.createElement('div'); pane.id = 'tab-new_customers'; pane.className = 'tab-content'; host.parentNode.insertBefore(pane, host);
    btn.addEventListener('click', function () {
      Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) { t.classList.remove('active'); });
      Array.prototype.forEach.call(document.querySelectorAll('.tab-content'), function (c) { c.classList.remove('active'); });
      document.body.classList.remove('reports-active');
      btn.classList.add('active'); pane.classList.add('active'); drawTab();
    });
    box = document.createElement('section'); box.id = 'nc-block'; box.setAttribute('aria-label', 'Ad spend to new customers');
    place();
    var timer; root.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(drawTab, 150); });
    fetch(FEED, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      .then(function (g) { data = g; loaded = true; drawBlock(); drawTab(); });
  }

  var api = { FEED: FEED, blockHtml: blockHtml, tabHtml: tabHtml, place: place };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.NewCustomers = api;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
  }
})(typeof window !== 'undefined' ? window : globalThis);
