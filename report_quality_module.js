/* =====================================================================
   COLDEST · REPORT QUALITY + POLISH LAYER
   Tell a real loss day from a data hole. Each revenue channel is compared
   with its median on the same weekday over the previous 4 weeks (REPORTS +
   PARTIAL_REPORTS). Missing on a weekday that usually has revenue = hole
   (verdict greyed, INCOMPLETE). Missing on a weekday that usually has none
   (Whatnot weekends) = expected. 60%+ below its usual = Check (only drops:
   promo spikes are real sales, a hole only ever reads low). A partial
   headline that does not equal its own channels is flagged too. Baselines
   are comparisons only — never added to a total, never shown as data.

   30-day window: the template averaged the last 30 REPORTS *rows*. When
   closed days are sparse (direct_v1 closed 10/31 + 11/01 while 9/28–10/30
   stayed partial) those 30 rows spanned Aug 31 – Nov 1. Here the 30-day
   average and the channel pies use the 30 *calendar* days ending at the
   latest day with data, as cfo_backend/rolling_totals.py does: a closed
   REPORTS row wins; otherwise the day's partial provisional totals; days
   in neither source are missing and never filled. A partial day this layer
   marks incomplete (usual source missing / headline ≠ channels) is left
   out of the averages and named in the label.

   Polish: −$3,856 (not $-3,856), ET times instead of raw ISO stamps,
   weekday dates, one as-of bar, a 30-day at-a-glance table, and cards older
   than a week folded behind one click (deep links still open them).

   Display-only augmentation: wraps the template's render functions and
   re-applies after each render. No MutationObserver (froze Analytics once).
   Same rules as the email: cfo_backend/report_quality.py in
   davidstarkk/coldest-cfo-dashboard.
   ===================================================================== */
(function (root) {
  'use strict';

  var CHANNELS = ['shopify', 'amazon', 'tiktok', 'whatnot', 'coldestworld'];
  var LABELS = { shopify: 'Shopify', amazon: 'Amazon', tiktok: 'TikTok', whatnot: 'Whatnot', coldestworld: 'ColdestWorld.com' };
  var CLOSED_KEYS = { shopify: 'shop_revenue', amazon: 'amz_revenue', tiktok: 'tiktok_revenue', whatnot: 'whatnot_revenue', coldestworld: 'coldestworld_revenue' };
  /* Channels added after history began (ColdestWorld.com, David 12/15): absent from a
     report, or flagged not_connected (feed not live yet), they are neither a hole nor
     a usual zero. Same rule as report_quality.OPTIONAL in the data repo. */
  var OPTIONAL = { coldestworld: 1 };
  var WEEKS = 4, MIN_WEEKS = 2, DROP_PCT = 60, SHOW_RECENT = 7, GLANCE_DAYS = 30, WINDOW_DAYS = 30;
  var CLOSED_CH = {
    shopify: { revenue: 'shop_revenue', ads: 'shop_ad_spend', profit: 'shop_net_profit' },
    amazon: { revenue: 'amz_revenue', ads: 'amz_ad_spend', profit: 'amz_net_profit' },
    tiktok: { revenue: 'tiktok_revenue', ads: 'tiktok_ad_spend', profit: 'tiktok_net_profit' },
    whatnot: { revenue: 'whatnot_revenue', ads: 'whatnot_ad_spend', profit: 'whatnot_net_profit' },
    coldestworld: { revenue: 'coldestworld_revenue', ads: 'coldestworld_ad_spend', profit: 'coldestworld_net_profit' }
  };
  var MISSING = '—';
  var GREY = '#9090b0';
  var ISO_STAMP = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})/g;

  function num(v) {
    if (v == null || v === '') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  function money(v, places) {
    var n = num(v);
    if (n == null) return MISSING;
    var p = places == null ? 2 : places;
    return (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: p, maximumFractionDigits: p });
  }

  function stampET(iso) {
    var t = new Date(iso);
    if (isNaN(t.getTime())) return String(iso == null ? '' : iso);
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
    }).format(t) + ' ET';
  }

  function noon(date) { return new Date(date + 'T12:00:00Z'); }

  function dayLabel(date) {
    var d = noon(date);
    if (isNaN(d.getTime())) return String(date);
    return d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  }

  function longDate(date) {
    var d = noon(date);
    if (isNaN(d.getTime())) return String(date);
    return d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  }

  function weekdayName(date) {
    return noon(date).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' });
  }

  function shiftDate(date, days) {
    var d = noon(date);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function median(vals) {
    var s = vals.slice().sort(function (a, b) { return a - b; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function presentPartial(c) {
    return !!c && num(c.revenue) != null && c.data_available !== false && !c.zero_assumed;
  }

  /* date → { date, closed, channels: { ch: revenue | null (no data) }, row }.
     Closed REPORTS win over a partial for the same date, as in renderReports. */
  function series(reports, partials) {
    var map = {};
    (partials || []).forEach(function (r) {
      if (!r || !r.date) return;
      var obs = r.channel_observations || {}, ch = {}, off = {};
      CHANNELS.forEach(function (k) {
        ch[k] = presentPartial(obs[k]) ? num(obs[k].revenue) : null;
        if (OPTIONAL[k] && ch[k] == null && (!obs[k] || obs[k].not_connected)) off[k] = true;
      });
      map[r.date] = { date: r.date, closed: false, channels: ch, off: off, row: r };
    });
    (reports || []).forEach(function (r) {
      if (!r || !r.date) return;
      var ch = {}, off = {};
      CHANNELS.forEach(function (k) {
        ch[k] = num(r[CLOSED_KEYS[k]]);
        if (OPTIONAL[k] && ch[k] == null) off[k] = true;
      });
      map[r.date] = { date: r.date, closed: true, channels: ch, off: off, row: r };
    });
    return map;
  }

  function baselines(date, map) {
    var out = {};
    CHANNELS.forEach(function (k) {
      var vals = [];
      for (var w = 1; w <= WEEKS; w++) {
        var e = map[shiftDate(date, -7 * w)];
        if (e) vals.push(e.channels[k] == null ? 0 : e.channels[k]);
      }
      out[k] = vals.length >= MIN_WEEKS ? median(vals) : null;
    });
    return out;
  }

  function assess(date, map) {
    var e = map[date];
    if (!e) return null;
    var usual = baselines(date, map);
    var q = { date: date, weekday: weekdayName(date), closed: e.closed, missing: [], expectedZero: [], notConnected: [], anomalies: [], status: {}, mismatch: null };
    CHANNELS.forEach(function (k) {
      var v = e.channels[k], base = usual[k];
      if (v == null && e.off && e.off[k]) { q.notConnected.push(k); q.status[k] = 'not_connected'; return; }
      if (v == null) {
        if (base === 0) { q.expectedZero.push(k); q.status[k] = 'none_expected'; }
        else { q.missing.push({ channel: k, label: LABELS[k], usual: base }); q.status[k] = 'missing'; }
        return;
      }
      q.status[k] = 'in';
      if (base) {
        var pct = (v / base - 1) * 100;
        if (pct <= -DROP_PCT) {
          q.anomalies.push({ channel: k, label: LABELS[k], revenue: v, usual: base, pct: pct });
          q.status[k] = 'check';
        }
      }
    });
    if (!e.closed) {
      var head = num((e.row.provisional_totals || {}).revenue);
      var sum = CHANNELS.reduce(function (s, k) { return s + (e.channels[k] || 0); }, 0);
      if (head != null && Math.abs(head - sum) > Math.max(1, 0.01 * sum)) q.mismatch = { headline: head, channels: sum };
    }
    q.sourcesIn = CHANNELS.filter(function (k) { return q.status[k] === 'in' || q.status[k] === 'check'; }).length;
    q.sourcesExpected = CHANNELS.length - q.expectedZero.length - q.notConnected.length;
    q.incomplete = q.missing.length > 0 || !!q.mismatch;
    return q;
  }

  function checks(q) {
    if (!q) return [];
    var out = q.missing.map(function (m) {
      return m.label + ' — no data yet' + (m.usual ? '; usual ' + q.weekday + ' ≈ ' + money(m.usual, 0) + '. Revenue and profit exclude it.' : '; no same-weekday history to compare.');
    });
    if (q.mismatch) {
      out.push('Headline revenue ' + money(q.mismatch.headline, 0) + ' does not match its channels (' + money(q.mismatch.channels, 0) +
        '). The day\'s totals were not recomputed after a restore, so its net profit is not reliable.');
    }
    q.anomalies.forEach(function (a) {
      out.push(a.label + ' ' + money(a.revenue, 0) + ' — ' + Math.abs(a.pct).toFixed(0) + '% below a usual ' + q.weekday +
        ' (' + money(a.usual, 0) + '). Check the source before reading the day.');
    });
    return out;
  }

  function chip(q) {
    if (!q) return null;
    if (q.missing.length) return { text: q.missing.map(function (m) { return m.label; }).join(' + ') + ' missing', cls: 'rq-warn' };
    if (q.mismatch) return { text: 'Totals don\'t add up', cls: 'rq-warn' };
    if (q.anomalies.length) return { text: 'Check ' + q.anomalies.map(function (a) { return a.label; }).join(', '), cls: 'rq-warn' };
    return { text: q.sourcesIn + ' of ' + q.sourcesExpected + ' sources in', cls: 'rq-ok' };
  }

  /* Newest-first dates, same list renderReports shows. */
  function sortedDates(map) {
    return Object.keys(map).sort(function (a, b) { return b.localeCompare(a); });
  }

  /* ------------------------------------------------------- rolling window */

  /* One day's company totals + per-channel figures for the window. Closed
     rows use the cron's already-blended per-channel nets; partial rows use
     the engine's provisional channel observations (opex already allocated).
     Nothing is re-derived and nothing missing is filled. */
  function dayTotals(e) {
    var r = e.row, t, ch = {};
    if (e.closed) {
      t = { revenue: num(r.total_revenue), ads: num(r.total_ad_spend), net_profit: num(r.net_profit), orders: num(r.total_orders) };
      CHANNELS.forEach(function (k) {
        var f = CLOSED_CH[k];
        ch[k] = { revenue: num(r[f.revenue]), ads: num(r[f.ads]), profit: num(r[f.profit]) };
      });
    } else {
      var p = r.provisional_totals || {}, obs = r.channel_observations || {};
      t = { revenue: num(p.revenue), ads: num(p.ads), net_profit: num(p.net_profit), orders: num(p.orders) };
      CHANNELS.forEach(function (k) {
        var c = obs[k];
        ch[k] = presentPartial(c) ? { revenue: num(c.revenue), ads: num(c.known_ads), profit: num(c.net_profit) } : { revenue: null, ads: null, profit: null };
      });
    }
    return { totals: t, channels: ch };
  }

  /* The n calendar days ending at `end` (default: latest day with data).
     Returns which days were used, excluded (incomplete partial) or missing,
     plus sums and per-day averages over the used days only. */
  function rolling(map, n, end) {
    n = n || WINDOW_DAYS;
    var dates = sortedDates(map);
    end = end || dates[0];
    if (!end) return null;
    var want = [], i;
    for (i = n - 1; i >= 0; i--) want.push(shiftDate(end, -i));
    var used = [], excluded = [], missing = [], closedDays = 0, partialDays = 0;
    var sum = { revenue: 0, ads: 0, net_profit: 0, orders: 0 };
    var ch = {}, profitDays = 0, observed = {};
    CHANNELS.forEach(function (k) { ch[k] = { revenue: 0, ads: 0, profit: 0 }; observed[k] = {}; });
    want.forEach(function (d) {
      var e = map[d];
      if (!e) { missing.push(d); return; }
      var q = e.closed ? null : assess(d, map);
      if (q && q.incomplete) { excluded.push({ date: d, reason: chip(q).text }); return; }
      var t = dayTotals(e);
      if (t.totals.revenue == null) { missing.push(d); return; }
      if (e.closed) closedDays++; else partialDays++;
      used.push(d);
      sum.revenue += t.totals.revenue;
      sum.ads += t.totals.ads || 0;
      sum.net_profit += t.totals.net_profit || 0;
      sum.orders += t.totals.orders || 0;
      var profitKnown = true;
      CHANNELS.forEach(function (k) {
        var c = t.channels[k];
        if (c.revenue != null) observed[k][d] = true;
        if (c.revenue != null) ch[k].revenue += c.revenue;
        if (c.ads != null) ch[k].ads += c.ads;
        if (c.profit != null) ch[k].profit += c.profit; else if (c.revenue) profitKnown = false;
      });
      if (profitKnown) profitDays++;
    });
    var days = used.length;
    return {
      window: n, start: want[0], end: end, used: used, excluded: excluded, missing: missing,
      days: days, closedDays: closedDays, partialDays: partialDays, profitDays: profitDays,
      sum: sum, channels: ch, observed: observed,
      avg: days ? { revenue: sum.revenue / days, ads: sum.ads / days, net_profit: sum.net_profit / days, orders: sum.orders / days } : null,
      mer: sum.ads > 0 ? sum.revenue / sum.ads : null,
      margin_pct: sum.revenue > 0 ? sum.net_profit / sum.revenue * 100 : null
    };
  }

  function windowLabel(w) {
    var bits = [dayLabel(w.start) + ' – ' + dayLabel(w.end), w.days + ' of ' + w.window + ' days'];
    var mix = [];
    if (w.closedDays) mix.push(w.closedDays + ' closed');
    if (w.partialDays) mix.push(w.partialDays + ' daily report' + (w.partialDays === 1 ? '' : 's'));
    if (mix.length) bits.push(mix.join(' + '));
    return bits.join(' · ');
  }

  function windowNote(w) {
    var out = [];
    if (w.excluded.length) out.push('Excluded (incomplete): ' + w.excluded.map(function (x) { return dayLabel(x.date) + ' — ' + x.reason; }).join('; '));
    if (w.missing.length) out.push('No report: ' + w.missing.map(dayLabel).join(', '));
    return out.join(' · ');
  }

  /* CHANNEL_DIST_30D-shaped object from the same window. Closed REPORTS
     per-channel nets and partial channel observations only; no new
     allocation. Whatnot and ColdestWorld.com have no paid ads, so their MER stays null. */
  function rollingDist(w, cwDay) {
    if (!w || !w.days) return null;
    var rev = {}, ads = {}, profit = {}, mer = {}, margin = {}, totR = 0, totA = 0, totP = 0;
    var cwFeedDays = 0, chans = {};
    CHANNELS.forEach(function (k) { var c = w.channels[k]; chans[k] = { revenue: c.revenue, ads: c.ads, profit: c.profit }; });
    /* ColdestWorld.com (David 12/15): on a used day whose report has no observation yet,
       its sales feed adds measured sales, no ads, and the feed's own margin rule
       (profit = sales x (100 - cost_pct) / 100, before OPEX). Never on missing or
       excluded days, never a $0 fill. */
    if (typeof cwDay === 'function') {
      var seen = (w.observed && w.observed.coldestworld) || {};
      (w.used || []).forEach(function (d) {
        if (seen[d]) return;
        var f = cwDay(d);
        if (!f || f.revenue == null || f.cost_pct == null) return;
        chans.coldestworld.revenue += f.revenue;
        chans.coldestworld.profit += f.revenue * (100 - f.cost_pct) / 100;
        cwFeedDays++;
      });
    }
    CHANNELS.forEach(function (k) {
      var c = chans[k];
      rev[k] = c.revenue; ads[k] = c.ads; profit[k] = c.profit;
      totR += c.revenue; totA += c.ads; totP += c.profit;
      mer[k] = c.ads > 0 ? Math.round(c.revenue / c.ads * 10000) / 10000 : null;
      margin[k] = c.revenue > 0 ? Math.round(c.profit / c.revenue * 10000) / 100 : 0;
    });
    rev.total = totR; ads.total = totA; profit.total = totP;
    return {
      as_of: w.end, days: w.days, start_date: w.start, end_date: w.end,
      revenue: rev, ad_spend: ads, profit: profit, channel_mer: mer, channel_margin_pct: margin,
      note: 'Per-channel profit from ' + w.profitDays + ' day' + (w.profitDays === 1 ? '' : 's') + ' · ' +
        (w.excluded.length + w.missing.length) + ' day(s) left out, not zero-filled · closed P&L nets + daily-report channel observations, no new allocation' +
        (cwFeedDays ? ' · ColdestWorld.com from its sales feed on ' + cwFeedDays + ' day' + (cwFeedDays === 1 ? '' : 's') + ' (80% margin, before OPEX; not in those days\u2019 totals yet)' : ''),
      coldestworld_feed_days: cwFeedDays,
      _source: 'report_quality:calendar_window',
      report_days: w.closedDays, partial_days: w.partialDays, profit_days: w.profitDays
    };
  }

  /* ------------------------------------------------------------------ DOM */

  var CSS = [
    '.rq-chip{display:inline-block;margin-left:8px;padding:1px 7px;border:1px solid currentColor;border-radius:999px;font-size:.6rem;font-weight:700;letter-spacing:.08em;vertical-align:middle;white-space:nowrap}',
    '.rq-ok{color:var(--green)}.rq-warn{color:var(--yellow)}.rq-muted{color:var(--text-muted)}',
    '.rq-checks{margin:4px 0 18px;padding:12px 14px;border:1px solid rgba(245,158,11,.45);border-radius:8px;background:rgba(245,158,11,.06)}',
    '.rq-checks .section-title{margin:0 0 8px;padding:0;color:var(--yellow)}',
    '.rq-checks ul{margin:0;padding-left:20px;color:var(--yellow);line-height:1.6;font-size:.85rem}',
    '#rq-asof{display:none;flex-wrap:wrap;gap:6px 20px;max-width:1400px;margin:0 auto 12px;padding:10px 14px;border:1px solid var(--border);border-radius:8px;background:var(--surface);font-size:.78rem;color:var(--text-muted)}',
    'body.reports-active #rq-asof{display:flex}',
    '#rq-asof b{color:var(--text);font-weight:600}',
    '.rq-yday-note{grid-column:1/-1;font-size:.82rem;color:var(--yellow)}',
    '#yday-bar.rq-top{max-width:1400px;margin:0 auto 12px;display:none}body.reports-active #yday-bar.rq-top{display:grid}',
    '#yday-bar .yday-title.rq-day{color:var(--text);font-size:1.45rem;font-weight:700;letter-spacing:0;text-transform:none;line-height:1.2}',
    '#rq-mer{display:flex;flex-wrap:wrap;align-items:center;gap:8px 28px;padding:10px 18px;margin-bottom:12px;border:1px solid rgba(99,102,241,.3);border-radius:10px;background:linear-gradient(135deg,rgba(99,102,241,.10),rgba(139,92,246,.06))}',
    '#rq-mer .rq-mer-l{font-size:.62rem;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted);font-weight:600;white-space:nowrap}',
    '#rq-mer .rq-mer-big{font-size:1.9rem;font-weight:700;line-height:1.1}',
    '#rq-mer .rq-mer-v{font-size:.92rem;font-weight:600;color:var(--text);margin-top:2px;white-space:nowrap}',
    '#rq-mer .rq-mer-sub{flex-basis:100%;font-size:.7rem;color:var(--text-muted)}',
    '#rq-glance{margin:4px 0 16px}',
    '#rq-glance .rq-scroll{overflow-x:auto;border:1px solid var(--border);border-radius:8px;background:var(--card)}',
    '#rq-glance td,#rq-glance th{padding:7px 10px;white-space:nowrap}',
    '#rq-glance tbody tr{cursor:pointer}#rq-glance tbody tr:hover{background:var(--card-hover)}',
    '#rq-glance td.rq-data,#rq-glance th.rq-data{text-align:left;font-family:var(--font-body);font-size:.72rem}',
    '.report-card.rq-folded{display:none}',
    '.rq-more{display:block;width:100%;margin:2px 0 12px;padding:10px;border:1px dashed var(--border);border-radius:8px;background:transparent;color:var(--cyan);font:600 .72rem var(--font-body);letter-spacing:.1em;text-transform:uppercase;cursor:pointer}',
    '@media (max-width:600px){#rq-glance .rq-hide-sm{display:none}#rq-glance td,#rq-glance th{padding:7px 6px}}'
  ].join('\n');

  // Keep the original report sections intact for drill-down and as a no-data fallback.
  CSS += `
    #executive-pulse { display:none; --muted-ep:#aab7d0; --gain-ep:#50e1a4; --warn-ep:#ffc074;
      font:13px/1.45 var(--font-body); font-variant-numeric:tabular-nums; margin:0 auto 14px; max-width:1400px }
    body.reports-active #executive-pulse { display:block }
    body.ep-ready:not(.ep-expanded) :is(#yday-bar,#rq-asof,#rolling-mer-slot,#avg30-bar,#channel-pies-30d) { display:none!important }
    #executive-pulse .ep-panel { background:#15192b; border:1px solid #2c344c; border-radius:12px; padding:14px; margin:10px 0 }
    #executive-pulse .ep-line { display:flex; align-items:center; flex-wrap:wrap; justify-content:space-between; gap:6px 12px }
    #executive-pulse .ep-sub { font-size:12px; color:var(--muted-ep) }
    #executive-pulse .ep-tag { color:var(--warn-ep); background:#352c28; border-radius:5px; padding:3px 7px }
    #executive-pulse .ep-title { font-weight:700; font-size:15px }
    #executive-pulse .ep-hero { display:grid; grid-template-columns:1.1fr 2fr 1.2fr; gap:20px; align-items:center;
      background:linear-gradient(110deg,#132636,#15192b 66%); border-color:#295370 }
    #executive-pulse .ep-label { color:#53e0eb; font-size:11px; font-weight:700; letter-spacing:.1em; text-transform:uppercase }
    #executive-pulse .ep-main { font-size:clamp(26px,3vw,38px); line-height:1.2; letter-spacing:-.04em; font-weight:700; margin:5px 0 }
    #executive-pulse .ep-pos { color:var(--gain-ep) }
    #executive-pulse .ep-neg { color:#ff8793 }
    #executive-pulse .ep-warn { color:var(--warn-ep) }
    #executive-pulse .ep-stats { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px }
    #executive-pulse .ep-stats b { display:block; font-size:clamp(15px,1.9vw,21px); letter-spacing:-.03em }
    #executive-pulse .ep-track { height:6px; background:#30394e; border-radius:4px; display:block; overflow:hidden; margin:6px 0 }
    #executive-pulse .ep-track i { display:block; height:100%; border-radius:4px }
    #executive-pulse .ep-week { padding-left:16px; border-left:1px solid #30394e }
    #executive-pulse .ep-plot { display:flex; gap:5px; position:relative; height:76px; margin:6px 0 }
    #executive-pulse .ep-plot i { flex:1; position:relative; background:#408f9d; border-radius:3px }
    #executive-pulse .ep-plot .ep-line-at { position:absolute; left:0; right:0; border-top:1px dashed #bdc8de; z-index:1 }
    #executive-pulse table { display:table; width:100%; border-collapse:collapse; font:inherit; margin:5px 0 0; white-space:nowrap }
    #executive-pulse :is(th,td) { padding:7px 5px; text-align:right; font-family:inherit; font-size:13px; text-transform:none;
      letter-spacing:0; border:0; border-bottom:1px solid #2c344c; background:none; vertical-align:middle }
    #executive-pulse th { color:var(--muted-ep); font-weight:500; font-size:12px }
    #executive-pulse :is(th,td):first-child { text-align:left; padding-left:0 }
    #executive-pulse :is(th,td):last-child { padding-right:0 }
    #executive-pulse tr:last-child td { border-bottom:0 }
    #executive-pulse .ep-dot { display:inline-block; width:8px; height:8px; margin-right:6px; border-radius:2px }
    #executive-pulse .ep-share { display:flex; gap:6px; align-items:center; justify-content:flex-end }
    #executive-pulse .ep-share .ep-track { width:65px; height:5px }
    #executive-pulse .ep-share span { min-width:44px }
    #executive-pulse .ep-period { display:grid; grid-template-columns:1fr auto 1fr; align-items:center; gap:6px 12px; padding:2px 0 }
    #executive-pulse .ep-range { text-align:right }
    #executive-pulse .ep-range .ep-warn { display:block }
    #executive-pulse .ep-tabs { display:grid; grid-template-columns:repeat(6,1fr); gap:2px; background:#222941; border-radius:8px; padding:3px }
    #executive-pulse .ep-tabs button { white-space:nowrap }
    #executive-pulse .ep-tabs button[aria-pressed=true] { background:#123746; color:#74f2ff; box-shadow:inset 0 0 0 1px #358698 }
    #executive-pulse .ep-tabs button:focus-visible { outline:2px solid #74f2ff; outline-offset:1px }
    @media(max-width:980px){
      #executive-pulse .ep-period { grid-template-columns:1fr; justify-items:center }
      #executive-pulse .ep-period .ep-label { display:none }
      #executive-pulse .ep-range { text-align:center }
      #executive-pulse .ep-range .ep-warn { display:inline }
      #executive-pulse .ep-range .ep-warn::before { content:" · " }
    }
    @media(max-width:600px){
      #executive-pulse .ep-tabs { width:100%; box-sizing:border-box; grid-template-columns:repeat(3,minmax(0,1fr)) }
      #executive-pulse .ep-tabs button { padding:6px 2px }
    }
    #executive-pulse button { font:600 12px var(--font-body); cursor:pointer; color:var(--muted-ep); border:0; background:none; border-radius:6px; padding:6px 10px }
    #executive-pulse button:is(:hover,[aria-pressed=true]) { background:#12162a; color:#fff }
    #executive-pulse .ep-note { border-top:1px solid #2c344c; padding-top:7px; margin-top:3px }
    #executive-pulse a,#executive-pulse button.ep-more { color:#53e0eb }
    #executive-pulse .ep-stack,#executive-pulse .ep-mer { display:none }
    #executive-pulse tfoot td { border-top:2px solid #455572; color:#e7faff; font-weight:700; background:#19243a }
    @media(max-width:860px){
      #executive-pulse .ep-hero { grid-template-columns:1fr 1.9fr }
      #executive-pulse .ep-ads .ep-track { display:none }
      #executive-pulse .ep-week,#executive-pulse .ep-wide { display:none }
    }
    @media(max-width:680px){
      #executive-pulse .ep-hero { grid-template-columns:1fr; gap:12px }
      #executive-pulse .ep-panel { padding:10px }
      #executive-pulse .ep-stats { gap:8px }
      #executive-pulse :is(th,td) { padding:6px 3px; font-size:12px }
      #executive-pulse .ep-desktop { display:none }
      #executive-pulse .ep-stack { display:block; font-size:10.5px; color:var(--muted-ep) }
      #executive-pulse button { min-height:38px }
      #executive-pulse .ep-sub { font-size:11px }
    }
    @media(max-width:430px){
      #executive-pulse :is(td,th) { padding:6px 2px; font-size:11px }
      #executive-pulse .ep-compact { display:none }
      #executive-pulse .ep-mer { display:block; font-size:10px; color:var(--muted-ep) }
      #executive-pulse .ep-channels :is(td,th):last-child { display:none }
      #executive-pulse .ep-dot { width:6px; height:6px; margin-right:3px }
      #executive-pulse .ep-stats { grid-template-columns:auto auto auto }
      #executive-pulse .ep-stats b { font-size:14px }
      #executive-pulse .ep-range .ep-warn { display:block }
      #executive-pulse .ep-range .ep-warn::before { content:none }
    }
    @media(max-width:346px){
      #executive-pulse .ep-panel { padding-inline:6px }
      #executive-pulse .ep-channels .ep-mer { white-space:normal; max-width:6ch; margin-left:auto }
      #executive-pulse .ep-channels :is(th,td) { letter-spacing:-.025em }
      #executive-pulse .ep-channels .ep-stack { white-space:normal; max-width:8ch }
      #executive-pulse .ep-channels td:nth-child(2) .ep-stack { margin-left:auto }
    }
    @media(max-width:360px){
      #executive-pulse .ep-scroll { overflow-x:auto }
      #executive-pulse .ep-stats { grid-template-columns:1fr 1fr }
    }
  `;

  var unfolded = false;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function injectCss() {
    if (document.getElementById('rq-style')) return;
    var s = el('style');
    s.id = 'rq-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  /* −$ and ET times in visible text (never touches markup or data). */
  function fixText(node) {
    if (!node) return;
    var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, null);
    var todo = [], n;
    while ((n = walker.nextNode())) {
      var s = n.nodeValue;
      ISO_STAMP.lastIndex = 0;
      if (s.indexOf('$-') !== -1 || ISO_STAMP.test(s)) todo.push(n);
    }
    todo.forEach(function (t) {
      t.nodeValue = t.nodeValue.replace(/\$-(?=\d)/g, '−$').replace(ISO_STAMP, stampET);
    });
  }

  function checksBox(flags) {
    var box = el('div', 'rq-checks');
    box.appendChild(el('div', 'section-title', 'Check before reading the day'));
    var ul = el('ul');
    flags.forEach(function (f) { ul.appendChild(el('li', null, f)); });
    box.appendChild(ul);
    return box;
  }

  function decorateCard(card, map) {
    var date = card.getAttribute('data-date');
    var e = map[date];
    if (!e || e.closed) return;
    var q = assess(date, map);
    var h3 = card.querySelector('.report-header h3');
    if (h3 && h3.firstChild && h3.firstChild.nodeType === 3 && /^\s*\d{4}-\d{2}-\d{2}/.test(h3.firstChild.nodeValue)) {
      h3.firstChild.nodeValue = dayLabel(date) + ' ';
    }
    var tag = card.querySelector('.day-tag');
    var c = chip(q);
    /* The template counts against a fixed 4; ColdestWorld.com made it 5 (12/15). */
    if (tag && tag.firstChild && tag.firstChild.nodeType === 3) {
      tag.firstChild.nodeValue = tag.firstChild.nodeValue.replace(/\d+\/4 REVENUE CHANNELS/, q.sourcesIn + '/' + q.sourcesExpected + ' REVENUE CHANNELS');
    }
    if (tag && c && !tag.querySelector('.rq-chip')) tag.appendChild(el('span', 'rq-chip ' + c.cls, c.text));
    if (q.incomplete) {
      card.style.borderLeftColor = GREY;
      var mv = card.querySelector('.report-header .mer-val');
      if (mv) { mv.style.color = GREY; mv.title = 'Incomplete day — not a profit or loss verdict yet'; }
      card.querySelectorAll('.report-body .section-title').forEach(function (t) {
        if (/^NET PROFIT:/.test(t.textContent)) t.style.color = GREY;
      });
    }
    var body = card.querySelector('.report-body');
    var flags = checks(q);
    if (body && flags.length && !body.querySelector('.rq-checks')) body.insertBefore(checksBox(flags), body.firstChild);
    if (!body) return;
    // The generated report also has a provider snapshot table. Hide inactive
    // entries there, leaving source warnings in the separate data notes.
    var sources=e.row.advertising_sources || {};
    var obs=e.row.channel_observations || {};
    body.querySelectorAll('table').forEach(function (table) {
      var header=table.querySelector('th');
      if (!header || header.textContent.trim() !== 'Provider') return;
      table.querySelectorAll('tbody tr').forEach(function (tr) {
        var key=tr.cells[0].textContent.trim().toLowerCase().replace(/ /g,'_');
        var a=sources[key];
        tr.hidden=!(a && num(a.spend)>0 && (a.complete || (key==='tiktok_ads' && a.closed_day && a.unallocated_spend!=null)));
      });
    });
    Array.prototype.forEach.call(body.querySelectorAll('tr'), function (tr) {
      var cells = tr.cells;
      if (!cells || cells.length < 5) return;
      var name = ((cells[0].firstChild && cells[0].firstChild.nodeValue) || '').trim().toLowerCase();
      if (cells.length===5 && obs[name]) {
        var o=obs[name];
        tr.hidden=!presentPartial(o) || ![o.revenue,o.orders,o.known_ads,o.net_profit].some(function(v){return !!num(v);});
      }
      if (q.status[name] === 'not_connected') {
        for (var j = 1; j < 5; j++) cells[j].textContent = MISSING;
        var off = cells[0].querySelector('small');
        if (off) off.textContent = 'Not live yet · sales feed not connected';
        return;
      }
      if (q.status[name] !== 'missing') return;
      for (var i = 1; i < 5; i++) cells[i].textContent = MISSING;
      var m = q.missing.filter(function (x) { return x.channel === name; })[0];
      var small = cells[0].querySelector('small');
      if (small) {
        small.textContent = 'Missing' + (m && m.usual ? ' — usual ' + q.weekday + ' ≈ ' + money(m.usual, 0) : '') + ' · adds $0 to totals';
        small.style.color = 'var(--yellow)';
      }
    });
  }

  function decorateLatest(map) {
    var bar = document.getElementById('yday-bar');
    var dateEl = bar && bar.querySelector('.yday-date');
    if (!dateEl) return;
    var date = dateEl.getAttribute('data-rq-date') || dateEl.textContent.trim();
    if (!map[date]) date = sortedDates(map)[0];
    var e = map[date];
    if (!e) return;
    dateEl.setAttribute('data-rq-date', date);
    /* The header is the day itself, large — not "latest available day". */
    var title = bar.querySelector('.yday-title');
    if (title) {
      title.textContent = longDate(date);
      title.classList.add('rq-day');
      dateEl.style.display = 'none';
    } else {
      dateEl.textContent = dayLabel(date);
    }
    if (e.closed) return;
    var q = assess(date, map);
    var c = chip(q);
    Array.prototype.forEach.call(bar.querySelectorAll('.yday-sub'), function (sub) {
      if (/source channels/.test(sub.textContent)) sub.textContent = q.sourcesIn + ' of ' + q.sourcesExpected + ' sources in' + (q.missing.length ? ' · ' + c.text : '');
    });
    /* Fourth column: the day's net margin (net profit / revenue, as published). */
    if (!bar.querySelector('.rq-margin')) {
      var p = e.row.provisional_totals || {};
      var rev = num(p.revenue), net = num(p.net_profit);
      var m = rev > 0 && net != null ? net / rev * 100 : null;
      var card = el('div', 'yday-card rq-margin');
      card.appendChild(el('div', 'yday-label', 'Net margin'));
      var v = el('div', 'yday-value', m == null ? MISSING : m.toFixed(1) + '%');
      if (m != null) v.style.color = m > 0 ? 'var(--green)' : m < 0 ? 'var(--red)' : GREY;
      card.appendChild(v);
      card.appendChild(el('div', 'yday-sub', 'Net profit ÷ revenue'));
      var cards = bar.querySelectorAll('.yday-card');
      var last = cards[cards.length - 1];
      bar.insertBefore(card, last ? last.nextSibling : null);
    }
    if (!q.incomplete) return;
    Array.prototype.forEach.call(bar.querySelectorAll('.yday-value'), function (v) { if (v.style.color) v.style.color = GREY; });
    if (!bar.querySelector('.rq-yday-note')) {
      bar.appendChild(el('div', 'rq-yday-note', 'Incomplete — not a profit or loss verdict yet. ' + checks(q)[0]));
    }
  }

  /* The day's card sits above the rolling MER strip. */
  function dayOnTop() {
    var slot = document.getElementById('rolling-mer-slot');
    var bar = document.getElementById('yday-bar');
    if (!slot || !bar || !slot.parentNode) return;
    bar.classList.add('rq-top');
    if (bar.nextElementSibling !== slot) slot.parentNode.insertBefore(bar, slot);
  }

  /* Company-wide rolling MER from the same daily reports as the cards and
     the 30-day average (all channels' revenue / all ad spend). The feed's
     mer_7d_pooled is Shopify D2C only, so it is shown as its own figure and
     never as the headline. Windows with left-out days are named, not judged. */
  function merHeader(map, end) {
    var w = rolling(map, 7, end);
    if (!w || !w.days) return null;
    var prev = rolling(map, 7, shiftDate(w.end, -1));
    var week = rolling(map, 7, shiftDate(w.end, -7));
    var m30 = rolling(map, WINDOW_DAYS, w.end);
    function full(x) { return x && x.days === x.window && x.mer != null; }
    return {
      window: w, mer: w.mer, complete: w.days === w.window,
      dod: full(w) && full(prev) ? w.mer - prev.mer : null,
      wow: full(w) && full(week) ? w.mer - week.mer : null,
      mer_30d: m30 ? m30.mer : null, days_30d: m30 ? m30.days : 0,
      revenue: w.sum.revenue, ads: w.sum.ads, margin_pct: w.margin_pct
    };
  }

  var lastMer = null; // what the template's widget was last painted with

  function renderMerHeader(map) {
    var slot = document.getElementById('rolling-mer-slot');
    var h = slot && merHeader(map);
    if (!h) return;
    var embedded = typeof ROLLING_MER_DATA !== 'undefined' ? ROLLING_MER_DATA : root.ROLLING_MER_DATA;
    var target = num(embedded && embedded.mer_target), breakeven = num(embedded && embedded.mer_breakeven);
    var feed = lastMer && lastMer.data && lastMer.data !== embedded && !lastMer.stale ? lastMer.data : null;
    var d2c = feed && feed.latest ? num(feed.latest.mer_7d_pooled) : null;
    var sig = JSON.stringify([h.window.end, h.window.used, h.revenue, h.ads, d2c, feed && feed.as_of]);
    var box = document.getElementById('rq-mer');
    if (box && box.getAttribute('data-rq') === sig) return;
    var color = !h.complete || h.mer == null ? GREY
      : target != null && h.mer >= target ? 'var(--green)'
      : breakeven != null && h.mer < breakeven ? 'var(--red)' : 'var(--yellow)';
    function x(v) { return v == null ? MISSING : v.toFixed(2) + 'x'; }
    function delta(v) { return v == null ? MISSING : (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2) + 'x'; }
    function dcol(v) { return v == null ? '' : v >= 0 ? 'var(--green)' : 'var(--red)'; }
    slot.textContent = '';
    box = el('div');
    box.id = 'rq-mer';
    box.setAttribute('data-rq', sig);
    var head = el('div');
    head.appendChild(el('div', 'rq-mer-l', '7-day MER · all channels'));
    var big = el('div', 'rq-mer-big', x(h.mer));
    big.style.color = color;
    head.appendChild(big);
    box.appendChild(head);
    var stats = [
      ['Day over day', delta(h.dod), dcol(h.dod)],
      ['Week over week', delta(h.wow), dcol(h.wow)],
      ['30-day MER', x(h.mer_30d)],
      ['7d revenue', fmt0(h.revenue)],
      ['7d ad spend', fmt0(h.ads)],
      ['7d net margin', h.margin_pct == null ? MISSING : h.margin_pct.toFixed(1) + '%']
    ];
    if (d2c != null) stats.push(['Shopify D2C 7d MER', x(d2c)]);
    stats.forEach(function (s) {
      var c = el('div');
      c.appendChild(el('div', 'rq-mer-l', s[0]));
      var v = el('div', 'rq-mer-v', s[1]);
      if (s[2]) v.style.color = s[2];
      c.appendChild(v);
      box.appendChild(c);
    });
    var sub = [windowLabel(h.window)];
    if (target != null) sub.push('Target ' + x(target));
    if (breakeven != null) sub.push('Breakeven ' + x(breakeven));
    var note = windowNote(h.window);
    if (note) sub.push(note);
    if (d2c != null) sub.push('Shopify D2C = Shopify net revenue ÷ D2C ad spend, as of ' + dayLabel(feed.as_of));
    box.appendChild(el('div', 'rq-mer-sub', sub.join(' · ')));
    slot.appendChild(box);
  }

  function fmt0(v) { return money(v, 0); }

  /* Replace the template's "last 30 REPORTS rows" bar with the calendar window. */
  function renderAverages(map) {
    var bar = document.getElementById('avg30-bar');
    if (!bar) return;
    var w = rolling(map, WINDOW_DAYS);
    if (!w || !w.days) return;
    var sig = JSON.stringify([w.start, w.end, w.used.length, w.sum]);
    if (bar.getAttribute('data-rq') === sig) return;
    var target = num(typeof CM_TARGET !== 'undefined' ? CM_TARGET : root.CM_TARGET);
    var label = w.window + '-day average · ' + windowLabel(w);
    var note = windowNote(w);
    bar.className = 'avg30-bar';
    bar.textContent = '';
    var head = el('div', 'avg30-header', label);
    head.setAttribute('data-rq', '1');
    bar.appendChild(head);
    [
      ['Avg daily revenue', fmt0(w.avg.revenue), fmt0(w.sum.revenue) + ' total'],
      ['Avg daily orders', Math.round(w.avg.orders).toLocaleString('en-US'), Math.round(w.sum.orders).toLocaleString('en-US') + ' total'],
      ['Avg daily ad spend', fmt0(w.avg.ads), (w.mer == null ? MISSING : w.mer.toFixed(2) + 'x') + ' MER'],
      ['Avg daily net profit', fmt0(w.avg.net_profit), (w.margin_pct == null ? MISSING : w.margin_pct.toFixed(1) + '%') + ' margin'],
      ['Monthly profit', fmt0(w.avg.net_profit * 30), 'avg × 30' + (target ? ' · ' + fmt0(target) + '/day target' : '')]
    ].forEach(function (c) {
      var card = el('div', 'avg30-card');
      card.appendChild(el('div', 'avg30-label', c[0]));
      card.appendChild(el('div', 'avg30-value', c[1]));
      card.appendChild(el('div', 'avg30-sub', c[2]));
      bar.appendChild(card);
    });
    if (note) {
      var n = el('div', 'rq-yday-note', note);
      bar.appendChild(n);
    }
    bar.setAttribute('data-rq', sig);
  }

  /* The template's renderChannelPies draws a fixed Shopify / Amazon / TikTok (+ Whatnot)
     set. piesHtml() draws every channel in CHANNELS that had sales in the window (David
     12/15: ColdestWorld.com is the fifth) from the same CHANNEL_DIST_30D object, same look.
     It only lays out the numbers it is given. */
  var PIE = {
    colors: { shopify: '#22c55e', amazon: '#f59e0b', tiktok: '#ec4899', whatnot: '#22d3ee', coldestworld: '#a78bfa' },
    spend: { shopify: 'Meta (Shopify)', amazon: 'Amazon Ads', tiktok: 'TikTok Ads', whatnot: 'Whatnot Ads', coldestworld: 'ColdestWorld.com' },
    mer: { shopify: 'SHOPIFY', amazon: 'AMAZON', tiktok: 'TIKTOK', whatnot: 'WHATNOT', coldestworld: 'COLDESTWORLD.COM' },
    short: { shopify: 'Shop', amazon: 'Amz', tiktok: 'TT', whatnot: 'WN', coldestworld: 'CW' },
    always: { shopify: 1, amazon: 1, tiktok: 1 }
  };

  function pieChannels(D) {
    return CHANNELS.filter(function (k) {
      var r = num(D.revenue && D.revenue[k]);
      return PIE.always[k] || (r != null && r > 0);
    });
  }

  function fmtK(v) {
    v = Number(v) || 0;
    var a = Math.abs(v);
    if (a >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
    if (a >= 1e3) return '$' + (v / 1e3).toFixed(0) + 'K';
    return '$' + Math.round(v).toLocaleString('en-US');
  }

  function pctOf(part, total) {
    if (!total) return '0.0%';
    var p = part / total * 100;
    return p > 0 && p < 0.05 ? '<0.1%' : p.toFixed(1) + '%'; // a small real channel never reads as zero
  }

  function donut(segs, center, size) {
    var cx = size / 2, cy = size / 2, R = size * 0.40, r = size * 0.26, start = -Math.PI / 2;
    var pos = segs.reduce(function (t, x) { return t + (x.value > 0 ? x.value : 0); }, 0);
    var paths = '', labels = '';
    function pt(rad, a) { return (cx + rad * Math.cos(a)) + ' ' + (cy + rad * Math.sin(a)); }
    segs.forEach(function (seg) {
      var v = seg.value > 0 ? seg.value : 0;
      if (!pos || !v) return; // a $0 channel stays in the legend, not as a sliver
      var ang = Math.min(v / pos * 2 * Math.PI, 2 * Math.PI - 1e-6);
      var end = start + ang, large = ang > Math.PI ? 1 : 0;
      paths += '<path d="M ' + pt(R, start) + ' A ' + R + ' ' + R + ' 0 ' + large + ' 1 ' + pt(R, end) +
        ' L ' + pt(r, end) + ' A ' + r + ' ' + r + ' 0 ' + large + ' 0 ' + pt(r, start) + ' Z" fill="' + seg.color + '" stroke="#0a0a0f" stroke-width="2"/>';
      var mid = start + ang / 2, c = Math.cos(mid);
      if (v / pos > 0.03) {
        labels += '<text x="' + (cx + (R + 18) * c) + '" y="' + (cy + (R + 18) * Math.sin(mid)) + '" fill="#e5e7eb" font-size="11" font-weight="600" text-anchor="' +
          (c > 0.1 ? 'start' : c < -0.1 ? 'end' : 'middle') + '" dominant-baseline="middle">' + (v / pos * 100).toFixed(1) + '%</text>';
      }
      start = end;
    });
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" style="display:block;margin:0 auto;overflow:visible;">' + paths + labels +
      '<text x="' + cx + '" y="' + (cy - 4) + '" fill="#e5e7eb" font-size="15" font-weight="700" text-anchor="middle">' + center + '</text>' +
      '<text x="' + cx + '" y="' + (cy + 14) + '" fill="#9ca3af" font-size="10" text-anchor="middle">30-day total</text></svg>';
  }

  function pieCard(title, subtitle, items, total) {
    var sorted = items.slice().sort(function (a, b) { return b.value - a.value; });
    var legend = sorted.map(function (it) {
      return '<div style="display:flex;align-items:center;gap:8px;" data-channel="' + it.key + '">' +
        '<span style="width:10px;height:10px;border-radius:2px;background:' + it.color + ';flex-shrink:0;"></span>' +
        '<span style="opacity:0.8;flex:1;">' + it.label + '</span>' +
        '<span style="font-weight:600;">' + fmtK(it.value) + '</span>' +
        '<span style="opacity:0.55;min-width:46px;text-align:right;">' + pctOf(it.value, total) + '</span></div>';
    }).join('');
    return '<div style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:18px 18px 16px;">' +
      '<div style="font-size:11px;letter-spacing:1.5px;font-weight:600;opacity:0.65;margin-bottom:2px;">' + title + '</div>' +
      '<div style="font-size:11px;opacity:0.5;margin-bottom:14px;">' + subtitle + '</div>' +
      donut(sorted, fmtK(total), 220) +
      '<div style="display:flex;flex-direction:column;gap:6px;font-size:12px;margin-top:12px;">' + legend + '</div></div>';
  }

  function piesHtml(D) {
    var keys = pieChannels(D);
    function items(field, labels) {
      return keys.map(function (k) { return { key: k, label: (labels || LABELS)[k], value: num(D[field][k]) || 0, color: PIE.colors[k] }; });
    }
    // Ad spend: like the template, Whatnot Ads only when it spent; ColdestWorld.com stays
    // in the legend at $0 and says why (it runs no paid ads), so the five channels read.
    var spendItems = items('ad_spend', PIE.spend).filter(function (it) {
      if (it.key === 'coldestworld') { if (!it.value) it.label += ' · no paid ads'; return true; }
      return PIE.always[it.key] || it.value > 0;
    });
    var margins = keys.map(function (k) { return PIE.short[k] + ' ' + ((D.channel_margin_pct || {})[k] || 0) + '%'; }).join(' / ');
    var profitSub = 'Share of $' + Math.round((num(D.profit.total) || 0) / 1000) + 'K total profit · channel margin: ' + margins;
    var mer = D.channel_mer || {};
    var cells = keys.map(function (k) {
      var m = num(mer[k]);
      var val = PIE.always[k] ? (m || 0).toFixed(2) + 'x' : m ? m.toFixed(2) + 'x' : 'N/A';
      return '<div style="text-align:center;" data-channel="' + k + '"><div style="font-size:10px;opacity:0.55;letter-spacing:1px;">' + PIE.mer[k] + ' MER</div>' +
        '<div style="font-size:20px;font-weight:700;color:' + PIE.colors[k] + ';margin-top:2px;">' + val + '</div>' +
        (!PIE.always[k] && !m ? '<div style="font-size:9px;opacity:0.45;margin-top:2px;">no paid ads</div>' : '') + '</div>';
    }).join('');
    var cw = keys.indexOf('coldestworld') >= 0
      ? '<br>ColdestWorld.com: Pro memberships + credit packs, no paid ads; profit is 80% of sales before OPEX on days drawn from its sales feed.'
      : '';
    return '<div style="margin-bottom:12px;padding-left:4px;">' +
      '<div style="font-size:11px;letter-spacing:1.5px;font-weight:600;opacity:0.65;color:#22d3ee;">30-DAY CHANNEL DISTRIBUTION</div>' +
      '<div style="font-size:11px;opacity:0.5;">' + D.start_date + ' → ' + D.end_date + ' · ' + D.days + ' days · Shopify/TikTok COGS normalized to 22.1% (Amazon unchanged)</div></div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;">' +
      pieCard('REVENUE BY CHANNEL', 'Where revenue comes from', items('revenue'), num(D.revenue.total) || 0) +
      pieCard('AD SPEND BY CHANNEL', 'Where ad dollars go', spendItems, num(D.ad_spend.total) || 0) +
      pieCard('PROFIT BY CHANNEL', profitSub, items('profit'), num(D.profit.total) || 0) + '</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:12px;margin-top:18px;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.06);border-radius:10px;padding:12px 16px;">' + cells + '</div>' +
      '<div style="font-size:10px;opacity:0.45;margin-top:10px;padding-left:4px;line-height:1.5;">' +
      'TikTok fee structure 30d: 6% referral + 15% affiliate + 2% processing + 14.5% shipping = 23% in platform/fulfillment costs (already deducted from TikTok profit). ' +
      'Amazon profit includes referral + FBA fees. ' +
      'TikTok\'s high MER reflects that most TikTok revenue comes from organic/affiliate, not paid ads (paid spend only ~$2K/day since 5/21).' + cw + '</div>';
  }

  function renderPies() {
    if (typeof document === 'undefined') return false;
    var D = typeof CHANNEL_DIST_30D !== 'undefined' ? CHANNEL_DIST_30D : root.CHANNEL_DIST_30D;
    var slot = document.getElementById('channel-pies-30d');
    if (!D || !slot || !D.revenue || !D.ad_spend || !D.profit) return false;
    slot.innerHTML = piesHtml(D);
    return true;
  }

  /* Point the 30-day pies at the same window (mutates the template's const
     object in place, as the data repo's dashboard_runtime.js does). */
  function applyDist(map) {
    var dist = typeof CHANNEL_DIST_30D !== 'undefined' ? CHANNEL_DIST_30D : root.CHANNEL_DIST_30D;
    if (!dist || typeof dist !== 'object') return;
    var w = rolling(map, WINDOW_DAYS);
    var pc = root.PaidChannels;
    var built = rollingDist(w, pc && typeof pc.coldestworldDay === 'function' ? pc.coldestworldDay : null);
    if (!built) return;
    var sig = JSON.stringify([built.start_date, built.end_date, built.days, built.revenue, built.profit]);
    if (dist._rqSig === sig) return;
    Object.keys(built).forEach(function (k) { dist[k] = built[k]; });
    dist._rqSig = sig;
    if (typeof root.renderChannelPies === 'function') {
      try { root.renderChannelPies(); } catch (err) { if (root.console) root.console.error('[report-quality] pies', err); }
    }
  }

  /* The template's pie sub-line hard-codes the cron's COGS note; after any
     pie render, describe the window the pies now show. */
  function fixPiesNote(map) {
    var dist = typeof CHANNEL_DIST_30D !== 'undefined' ? CHANNEL_DIST_30D : root.CHANNEL_DIST_30D;
    var slot = document.getElementById('channel-pies-30d');
    if (!dist || !dist._rqSig || !slot) return;
    var w = rolling(map, WINDOW_DAYS);
    if (!w) return;
    var text = windowLabel(w) + ' · ' + dist.note;
    Array.prototype.forEach.call(slot.querySelectorAll('div'), function (d) {
      if (d.children.length === 0 && d.textContent.indexOf(dist.start_date + ' → ' + dist.end_date) === 0 && d.textContent !== text) d.textContent = text;
    });
  }

  function asOfBar(map, reports) {
    var slot = document.getElementById('rolling-mer-slot');
    if (!slot || !slot.parentNode) return;
    var bar = document.getElementById('rq-asof');
    if (!bar) {
      bar = el('div');
      bar.id = 'rq-asof';
      slot.parentNode.insertBefore(bar, slot);
    }
    var dates = sortedDates(map);
    var latest = dates[0];
    var q = latest ? assess(latest, map) : null;
    var closed = (reports || []).map(function (r) { return r.date; }).filter(Boolean).sort().pop();
    var parts = [];
    if (latest) parts.push(['Latest day', dayLabel(latest) + (q && !q.closed ? ' · ' + chip(q).text : '')]);
    if (closed) parts.push(['Closed P&L through', dayLabel(closed)]);
    var openDays = dates.filter(function (d) { return !map[d].closed; }).length;
    if (openDays) parts.push(['Open (partial) days', String(openDays)]);
    bar.textContent = '';
    parts.forEach(function (p) {
      var span = el('span');
      span.appendChild(document.createTextNode(p[0] + ': '));
      span.appendChild(el('b', null, p[1]));
      bar.appendChild(span);
    });
  }

  function openDate(date) {
    unfold();
    if (root.location.hash === '#' + date && typeof root.openFromHash === 'function') root.openFromHash();
    else root.location.hash = date;
  }

  function glance(map) {
    var tab = document.getElementById('tab-reports');
    if (!tab || document.getElementById('rq-glance')) return;
    var dates = sortedDates(map).slice(0, GLANCE_DAYS);
    if (!dates.length) return;
    var wrap = el('div');
    wrap.id = 'rq-glance';
    wrap.appendChild(el('div', 'section-title', 'Last ' + dates.length + ' days at a glance'));
    var scroll = el('div', 'rq-scroll');
    var table = el('table');
    var thead = el('thead'), hr = el('tr');
    [['Day'], ['Revenue'], ['Net profit'], ['MER', 'rq-hide-sm'], ['Data', 'rq-data']].forEach(function (h) { hr.appendChild(el('th', h[1] || null, h[0])); });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = el('tbody');
    dates.forEach(function (d) {
      var e = map[d], r = e.row, q = assess(d, map);
      var p = e.closed ? { revenue: r.total_revenue, net_profit: r.net_profit, mer: r.mer } : (r.provisional_totals || {});
      var tr = el('tr');
      tr.appendChild(el('td', null, dayLabel(d)));
      tr.appendChild(el('td', null, money(p.revenue, 0)));
      var net = el('td', null, money(p.net_profit, 0));
      var n = num(p.net_profit);
      net.style.color = q && q.incomplete && !e.closed ? GREY : n > 0 ? 'var(--green)' : n < 0 ? 'var(--red)' : 'var(--text-muted)';
      tr.appendChild(net);
      tr.appendChild(el('td', 'rq-hide-sm', num(p.mer) == null ? MISSING : Number(p.mer).toFixed(2) + 'x'));
      var c = e.closed ? { text: 'Closed', cls: 'rq-muted' } : chip(q);
      var data = el('td', 'rq-data');
      data.appendChild(el('span', 'rq-chip ' + c.cls, c.text));
      tr.appendChild(data);
      tr.addEventListener('click', function () { openDate(d); });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    scroll.appendChild(table);
    wrap.appendChild(scroll);
    tab.insertBefore(wrap, tab.firstChild);
  }

  function fold() {
    var tab = document.getElementById('tab-reports');
    if (!tab || unfolded) return;
    var cards = tab.querySelectorAll('.report-card[data-date]');
    var hash = (root.location.hash || '').slice(1);
    var targetIdx = -1;
    Array.prototype.forEach.call(cards, function (card, i) { if (card.getAttribute('data-date') === hash) targetIdx = i; });
    if (cards.length <= SHOW_RECENT || targetIdx >= SHOW_RECENT) { unfold(); return; }
    if (tab.querySelector('.rq-more')) return;
    for (var i = SHOW_RECENT; i < cards.length; i++) cards[i].classList.add('rq-folded');
    var btn = el('button', 'rq-more', 'Show ' + (cards.length - SHOW_RECENT) + ' earlier days');
    btn.type = 'button';
    btn.addEventListener('click', unfold);
    cards[SHOW_RECENT - 1].parentNode.insertBefore(btn, cards[SHOW_RECENT]);
  }

  function unfold() {
    unfolded = true;
    var tab = document.getElementById('tab-reports');
    if (!tab) return;
    Array.prototype.forEach.call(tab.querySelectorAll('.report-card.rq-folded'), function (c) { c.classList.remove('rq-folded'); });
    var btn = tab.querySelector('.rq-more');
    if (btn) btn.parentNode.removeChild(btn);
  }

  var WRAPPED = ['renderReports', 'renderYesterday', 'render30DayAverages', 'renderChannelPies'];

  function pulseChannels(map, dates, cwDay) {
    const rows = CHANNELS.map(k => ({ key:k, revenue:null, ads:null, profit:null, orders:null }));
    const total = {revenue:null, ads:null, profit:null, orders:null};
    let feedDays = 0;
    function add(target, key, amount) {
      const v = num(amount);
      if (v != null) target[key] = (target[key] || 0) + v;
    }
    dates.forEach(date => {
      const e = map[date], byChannel = dayTotals(e).channels;
      rows.forEach(row => {
        const k = row.key;
        let c = byChannel[k];
        const fields = CLOSED_CH[k];
        let orders = e.closed ? e.row[fields.revenue.replace('_revenue','_orders')]
          : ((e.row.channel_observations || {})[k] || {}).orders;
        if (k === 'coldestworld' && c.revenue == null && cwDay) {
          const f = cwDay(date);
          if (f && num(f.revenue) != null && num(f.cost_pct) != null) {
            c = {revenue:f.revenue, ads:0, profit:f.revenue * (100 - f.cost_pct) / 100};
            orders = f.orders;
            feedDays++;
          }
        }
        if (c.revenue || c.ads || c.profit || (c.revenue != null && num(orders))) row.active=true;
        if (c.revenue != null) add(row, 'orders', orders);
        ['revenue','ads','profit'].forEach(field => add(row,field,c[field]));
      });
    });
    rows.forEach(row => Object.keys(total).forEach(field => add(total, field, row[field])));
    // Sum the underlying amounts first. Ratios always use the combined dollars.
    [total].concat(rows).forEach(row => {
      row.mer = row.ads > 0 && row.revenue != null ? row.revenue / row.ads : null;
      row.margin = row.revenue > 0 && row.profit != null ? 100 * row.profit / row.revenue : null;
      row.share = total.revenue > 0 && row.revenue != null ? 100 * row.revenue / total.revenue : null;
    });
    return { rows:rows.filter(r=>r.active), total, feedDays };
  }

  function pulseAds(map, dates) {
    const pc = root.PaidChannels;
    const platforms = [
      ['meta','Meta','#699aff'], ['amazon','Amazon','#ffac42'], ['google_ads','Google Ads','#6cdca2'],
      ['tiktok_ads','TikTok','#f574a6'], ['whatnot','Whatnot','#43d4e6'], ['applovin','AppLovin','#b59afa'],
      ['snapchat_ads','Snapchat','#ffe172'], ['bing_ads','Bing','#4ec9b0'], ['reddit_ads','Reddit','#fa7848'],
      ['chatgpt_ads','ChatGPT','#90dabd'], ['pinterest_ads','Pinterest','#f15062'], ['x_ads','X','#e1e5ee'],
      ['taboola_ads','Taboola','#749afa'], ['outbrain_ads','Outbrain','#ec9658'], ['spotify_ads','Spotify','#58d670']
    ];
    const all = platforms.map(([key,label,color]) => ({key,label,color,cents:0,days:0,observed:0}));
    const app = {clicks:0,sales:0,revenue:0,known:true,late:0,missing:0};
    let booked=0, covered=0;
    dates.forEach(date => {
      const e = map[date];
      if (!e) return;
      const day = dayTotals(e);
      const src = e.row.advertising_sources || (pc && pc.adSources && pc.adSources(date)) || {};
      if (day.totals.ads != null) booked += Math.round(day.totals.ads*100);
      if (e.row._appDailyCost) app.late += e.row._appDailyCost;
      if (Object.keys(src).length) covered++;
      all.forEach(r => {
        const k = r.key;
        const a = src[k] || src[k.replace(/_ads$/,'')];
        let cost = null;
        if (k === 'amazon' || k === 'whatnot') cost = day.channels[k].ads;
        else if (a && a.status !== 'no_feed' && (!a.date || a.date === date) &&
            (a.complete === true || (k === 'x_ads' && a.live) ||
             (k === 'tiktok_ads' && a.closed_day && a.unallocated_spend != null))) cost = num(a.spend);
        else if (k === 'applovin' && e.closed) cost = num(e.row.applovin_spend);
        else if (k === 'tiktok_ads' && !a) cost = day.channels.tiktok.ads;
        if (k === 'applovin' && cost == null) app.missing++;
        if (cost != null) r.observed++;
        // Click-attributed conversions can arrive on zero-spend days.
        if (k === 'applovin' && cost != null) {
          const node = (pc && pc.appDaily && pc.appDaily(date)) || a || {};
          const clicks=num(node.clicks), sales=num(node.conversions);
          const revenue=num(node.platform_revenue == null ? node.revenue : node.platform_revenue);
          if (node.revenue_known === false || revenue == null || clicks == null || sales == null ||
              Math.round(num(node.spend)*100) !== Math.round(cost*100)) app.known=false;
          else { app.clicks+=clicks; app.sales+=sales; app.revenue+=revenue; }
        }
        if (!(Math.round(cost*100)>0)) return;
        r.days++;
        r.cents += Math.round(cost*100);
      });
    });
    const rows = all.filter(r=>r.cents>0).sort((a,b)=>b.cents-a.cents);
    const cents = rows.reduce((sum,r)=>sum+r.cents,0);
    return {rows,all,cents,booked,app,covered};
  }

  const PULSE_PERIODS = [1,7,30,60,90,365];

  function pulseSummary(map, period, target, yesterday, cwDay) {
    if (!PULSE_PERIODS.includes(period)) period = 1;
    const dates = sortedDates(map), date = dates[0];
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
    const e = map[date], q = assess(date,map), t = dayTotals(e).totals;
    if (t.revenue == null) return '';
    const week = rolling(map,7,date), month = rolling(map,30,date);
    // Both breakdowns use the exact same eligible calendar dates.
    const selected = period === 1 ? null : period === 7 ? week : period === 30 ? month : rolling(map,period,date);
    const scope = selected ? selected.used : [date];
    const ch = pulseChannels(map,scope,cwDay);
    const daily = date === yesterday ? 'Yesterday' : 'Latest day';
    const safe = v => String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const ratio = v => v == null ? MISSING : v.toFixed(2)+'×';
    const pct = v => v == null ? MISSING : v.toFixed(1)+'%';
    const count = v => v == null ? MISSING : v.toLocaleString('en-US');
    const tone = v => v > 0 ? 'ep-pos' : v < 0 ? 'ep-neg' : '';
    const track = (width,color) => `<span class="ep-track"><i style="width:${Math.min(100,Math.max(0,width))}%;background:${color}"></i></span>`;
    const short = d => noon(d).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
    const dated = d => short(d)+', '+d.slice(0,4);
    const range = !selected ? dated(date) :
      (selected.start.slice(0,4) === date.slice(0,4) ? short(selected.start) : dated(selected.start))+' – '+dated(date);
    const coverage = scope.length < period
      ? `<span class="ep-warn">${scope.length} of ${period} days included</span>` : '';
    const hasGoal = target > 0 && t.net_profit != null && !q.incomplete;
    const gap = t.net_profit - target;
    const goal = hasGoal ? `<div class="ep-sub">Profit ${gap === 0 ? 'at goal' : fmt0(Math.abs(gap))+(gap > 0 ? ' above' : ' below')+' goal'}</div>
      ${track(t.net_profit/target*100,'var(--gain-ep)')}
      <div class="ep-line ep-sub"><b>${Math.round(t.net_profit/target*100)}% of profit goal</b>${fmt0(target)}</div>` : '';
    const costs = t.ads != null && t.net_profit != null ? t.revenue-t.ads-t.net_profit : null;
    const stats = [
      ['Net profit',fmt0(t.net_profit)], ['Net margin',pct(t.revenue > 0 && t.net_profit != null ? 100*t.net_profit/t.revenue : null)],
      ['Blended MER',ratio(t.ads > 0 ? t.revenue/t.ads : null)], ['Ad spend',fmt0(t.ads)],
      ['Costs + OPEX',fmt0(costs)], ['Orders',count(t.orders)]
    ];
    const points = Array.from({length:7},(_,i) => {
      const d = shiftDate(date,i-6);
      return {date:d, profit:week.used.includes(d) ? dayTotals(map[d]).totals.net_profit : null};
    });
    const high = Math.max(1,target || 0,...points.map(p=>p.profit || 0))*1.08;
    const low = Math.min(0,...points.map(p=>p.profit || 0));
    const y = v => 100*(high-v)/(high-low);
    const bars = points.map(p => {
      const v = p.profit;
      const color = v == null ? 'transparent' : v < 0 ? '#ff8793' : p.date === date ? 'var(--warn-ep)' : '#408f9d';
      const label = short(p.date)+' · '+(v == null ? 'Unavailable' : fmt0(v));
      return `<i title="${label}" aria-label="${label}" role="img" style="top:${y(Math.max(v,0))}%;height:${Math.abs(y(v)-y(0))}%;background:${color}"></i>`;
    }).join('');
    function adPanel() {
      const n=period;
      const ads=pulseAds(map,scope);
      const priorEnd=shiftDate(date,-n);
      const priorDates=scope.length!==n ? [] : rolling(map,n,priorEnd).used;
      const before=priorDates.length===n ? pulseAds(map,priorDates) : null;
      const compare=before && before.covered===n && ads.covered===n;
      const notes=[];
      if (!compare) notes.push('Comparison unavailable until both periods have complete data.');
      if (ads.app.late) notes.push(`${money(ads.app.late)} in late AppLovin spend included.`);
      if (ads.app.missing) notes.push(`AppLovin unverified on ${ads.app.missing} ${ads.app.missing===1?'day':'days'}.`);
      if (ads.cents!==ads.booked) notes.push(`Company spend ${money(ads.booked/100)}. Platform totals differ by ${money(Math.abs(ads.cents-ads.booked)/100)}.`);
      const ap=ads.rows.find(r=>r.key==='applovin');
      if (ap && !ads.app.missing && ads.app.known) notes.push(`AppLovin · UTC · ${count(ads.app.clicks)} clicks · ${count(ads.app.sales)} sales · ${money(ads.app.revenue)} attributed · ${ratio(ads.app.revenue*100/ap.cents)} ROAS.`);
      function adRow(r) {
        const prev=compare && r.key && before.all.find(x=>x.key===r.key);
        const prior=compare && (!r.key || (prev.observed===n && r.observed===n)) ? (r.key ? prev.cents : before.cents) : null;
        const delta=prior>0 ? (r.cents-prior)*100/prior : null;
        const share=100*r.cents/ads.cents;
        const label=r.key ? `<span class="ep-dot" style="background:${r.color}"></span>${r.label}` : 'Ad total';
        return `<tr><td>${label}</td><td><b>${money(r.cents/100)}</b></td>
          <td><div class="ep-share">${r.key ? track(share,r.color) : ''}<span>${share<0.05?'&lt;0.1%':pct(share)}</span></div></td>
          ${n===1?'':`<td class="${compare?'ep-desktop':''}">${r.key ? r.days : MISSING}</td>`}
          ${compare ? `<td class="ep-desktop">${prior==null ? MISSING : money(prior/100)}</td>
          <td>${delta==null ? MISSING : (delta>0?'+':'')+pct(delta)}</td>` : ''}</tr>`;
      }
      return `<div class="ep-panel" id="ep-ads"><div class="ep-title">Ad breakdown</div>
        ${ads.rows.length ? `<div class="ep-scroll"><table class="ep-ads" aria-label="Ad totals"><thead><tr><th>Platform</th><th>Spend</th><th>Share</th>
          ${n===1?'':`<th class="${compare?'ep-desktop':''}">Active days</th>`}
          ${compare ? `<th class="ep-desktop">${n===1?'Prior day':'Prior '+n+' days'}</th><th>Change</th>` : ''}</tr></thead>
          <tbody>${ads.rows.map(adRow).join('')}</tbody><tfoot>${adRow(ads)}</tfoot></table></div>` : '<div class="ep-sub">No active ad spend reported.</div>'}
        ${notes.length ? `<div class="ep-note ep-sub" aria-live="polite">${notes.join(' ')}</div>`:''}</div>`;
    }
    function channel(r) {
      const k = r.key, color = PIE.colors[k];
      const label = k ? `<span class="ep-dot" style="background:${color}"></span>${k === 'coldestworld' ? 'ColdestWorld' : LABELS[k]}` : 'Channel total';
      return `<tr><td>${label}<small class="ep-stack">${count(r.orders)} orders</small></td>
        <td>${fmt0(r.revenue)}<small class="ep-stack">${fmt0(r.ads)} ads</small></td>
        <td class="ep-wide"><div class="ep-share">${k ? track(r.share || 0,color) : ''}<span>${pct(r.share)}</span></div></td>
        <td class="ep-desktop">${count(r.orders)}</td><td class="ep-desktop">${fmt0(r.ads)}</td>
        <td title="${money(r.profit)}"><b class="${tone(r.profit)}">${fmt0(r.profit)}</b></td>
        <td class="${r.profit < 0 ? 'ep-neg' : ''}">${pct(r.margin)}<small class="ep-mer">${ratio(r.mer)} MER</small></td><td>${ratio(r.mer)}</td></tr>`;
    }
    const notes = [], company = selected ? selected.sum : t;
    if (ch.feedDays) notes.push(`ColdestWorld includes ${ch.feedDays} extra sales feed day(s) before OPEX, outside the company totals.`);
    if (ch.total.ads != null && company.ads != null && company.ads - ch.total.ads >= .005)
      notes.push(`${money(company.ads-ch.total.ads)} in ad spend is outside the channels.`);
    if (ch.total.profit != null && company.net_profit != null && Math.abs(company.net_profit-ch.total.profit) >= .005)
      notes.push(`Company net profit is ${money(company.net_profit)} after adjustments.`);
    notes.push('Totals use unrounded amounts. A dash means unavailable or not applicable.');
    const closed = dates.find(d=>map[d].closed);
    const checksText = checks(q).map(safe).join(' ');
    return `<div class="ep-line"><span class="ep-title">${longDate(date)}</span>
      <span class="ep-sub"><span class="ep-tag">${q.incomplete ? 'Incomplete' : e.closed ? 'Closed report' : 'Provisional'}</span>
      &nbsp; ${q.sourcesIn}/${q.sourcesExpected} revenue sources</span></div>
      ${checksText ? `<div class="ep-warn">${checksText}</div>` : ''}
      <div class="ep-panel ep-hero"><div><div class="ep-label">${daily} · Revenue</div>
        <div class="ep-main ${q.incomplete ? '' : tone(t.revenue)}" title="${money(t.revenue)}">${fmt0(t.revenue)}</div>${goal}</div>
        <div class="ep-stats">${stats.map(s=>`<div><span class="ep-sub">${s[0]}</span><b>${s[1]}</b></div>`).join('')}</div>
        <div class="ep-week"><div class="ep-line"><b>Daily profit</b><span class="ep-sub">${target > 0 ? '– – '+fmt0(target)+' goal' : '7 days'}</span></div>
          <div class="ep-plot">${bars}${target > 0 ? `<span class="ep-line-at" style="top:${y(target)}%"></span>` : ''}</div>
          <div class="ep-line ep-sub">${short(week.start)}<span>${short(date)}</span></div></div></div>
      <div class="ep-period">
        <span class="ep-label">Channels &amp; ads</span>
        <div class="ep-tabs" role="group" aria-label="Channel and ad breakdown period">${PULSE_PERIODS.map(n=>
          `<button type="button" data-ep="${n}" aria-controls="ep-channels ep-ads" aria-pressed="${n===period}">${n===1 ? daily : n+' days'}</button>`).join('')}</div>
        <span class="ep-range ep-sub" aria-live="polite">${range} ${coverage}</span>
      </div>
      <div class="ep-panel" id="ep-channels"><div class="ep-title">Channel breakdown</div>
        <div class="ep-scroll"><table class="ep-channels" aria-label="Channel totals"><thead><tr><th>Channel</th><th>Revenue</th><th class="ep-wide">Share</th>
          <th class="ep-desktop">Orders</th><th class="ep-desktop">Ad spend</th><th>Profit</th><th>Margin</th><th>MER</th></tr></thead>
          <tbody>${ch.rows.map(channel).join('')}</tbody><tfoot>${channel(ch.total)}</tfoot></table></div>
        <div class="ep-note ep-sub" aria-live="polite">${notes.join(' ')}</div></div>
      ${adPanel()}
      <div class="ep-line ep-sub"><span><a href="#${date}">Data notes</a>${closed ? ' · Closed through '+short(closed) : ''} · ${month.partialDays} daily estimates in 30 days. Missing costs may overstate profit.</span>
      <button type="button" class="ep-more" aria-expanded="false">Show original charts</button></div>`;
  }

  // The LTV vs CAC block sits inside this panel under the headline numbers, the winning
  // Meta ads block above the Ad breakdown. A redraw drops both, so put them back.
  function placeGauge() { [root.LtvCac, root.NewCustomers, root.WinnersGauge].forEach(function (m) { if (m) m.place(); }); }

  function renderPulse(map) {
    const anchor = document.getElementById('rq-asof');
    if (!anchor || !anchor.parentNode) return;
    let panel = document.getElementById('executive-pulse');
    const selected = panel && panel.querySelector('[data-ep][aria-pressed=true]');
    const period = selected ? Number(selected.dataset.ep) : 1;
    const target = num(typeof CM_TARGET !== 'undefined' ? CM_TARGET : root.CM_TARGET);
    const parts = new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const today = ['year','month','day'].map(key=>parts.find(p=>p.type===key).value).join('-');
    const pc = root.PaidChannels;
    const cw = pc && typeof pc.coldestworldDay === 'function' ? pc.coldestworldDay : null;
    function update(n) {
      const html = pulseSummary(map,n,target,shiftDate(today,-1),cw);
      if (!html) {
        if (panel) panel.remove();
        document.body.classList.remove('ep-ready','ep-expanded');
        return;
      }
      if (!panel) {
        panel = el('section');
        panel.id = 'executive-pulse';
        panel.setAttribute('aria-label','Executive Pulse');
        anchor.parentNode.insertBefore(panel,anchor);
      }
      const focused = panel.contains(document.activeElement);
      if (panel._summary !== html) {
        const control=focused && document.activeElement.classList.contains('ep-more') ? '.ep-more' : '[data-ep][aria-pressed=true]';
        panel.innerHTML = html;
        panel._summary = html;
        placeGauge();
        if (focused) panel.querySelector(control).focus({preventScroll:true});
      }
      document.body.classList.add('ep-ready');
      function more() {
        const open = document.body.classList.contains('ep-expanded');
        const button = panel.querySelector('.ep-more');
        button.setAttribute('aria-expanded',String(open));
        button.textContent = open ? 'Hide original charts' : 'Show original charts';
      }
      more();
      panel.onclick = function(event) {
        const b = event.target.closest('button');
        if (!b) return;
        if (b.dataset.ep) update(Number(b.dataset.ep));
        else if (b.classList.contains('ep-more')) {
          document.body.classList.toggle('ep-expanded');
          more();
        }
      };
    }
    update(period);
  }

  function apply() {
    if (typeof document === 'undefined') return;
    WRAPPED.forEach(wrap); // renderChannelPies is defined after this module loads
    wrapMerWidget();
    var reports = typeof REPORTS !== 'undefined' ? REPORTS : root.REPORTS;
    var partials = typeof PARTIAL_REPORTS !== 'undefined' ? PARTIAL_REPORTS : root.PARTIAL_REPORTS;
    var map = series(reports, partials);
    injectCss();
    var tab = document.getElementById('tab-reports');
    if (tab) Array.prototype.forEach.call(tab.querySelectorAll('.report-card[data-date]'), function (card) { decorateCard(card, map); });
    glance(map);
    fold();
    decorateLatest(map);
    renderAverages(map);
    applyDist(map);
    fixPiesNote(map);
    asOfBar(map, reports);
    dayOnTop();
    renderMerHeader(map);
    fixText(document.getElementById('yday-bar'));
    fixText(document.getElementById('reports-summary'));
    fixText(tab);
    try { renderPulse(map); } catch (err) {
      document.body.classList.remove('ep-ready');
      const panel = document.getElementById('executive-pulse');
      if (panel) panel.remove();
      if (root.console) root.console.error('[executive-pulse]',err);
    }
    placeGauge();
  }

  var pending = null;
  function schedule() {
    if (pending) return;
    pending = setTimeout(function () {
      pending = null;
      try { apply(); } catch (err) { if (root.console) root.console.error('[report-quality]', err); }
    }, 0);
  }

  function wrap(name) {
    var fn = root[name];
    if (typeof fn !== 'function' || fn.__rqWrapped) return;
    var wrapped = function () {
      // The pies are drawn here (piesHtml) so a fifth channel shows; the template's own
      // renderer is the fallback when the slot or the data is not there.
      var out = name === 'renderChannelPies' && renderPies() ? undefined : fn.apply(this, arguments);
      schedule();
      return out;
    };
    wrapped.__rqWrapped = true;
    root[name] = wrapped;
  }

  /* The template paints its own (taller, D2C-feed) widget; keep what it was
     given and repaint the compact company-wide strip over it. */
  function wrapMerWidget() {
    var fn = root.renderRollingMer;
    if (typeof fn !== 'function' || fn.__rqWrapped) return;
    var wrapped = function (resolved) {
      if (resolved) lastMer = resolved;
      var out = fn.apply(this, arguments);
      try { apply(); } catch (err) { if (root.console) root.console.error('[report-quality]', err); }
      return out;
    };
    wrapped.__rqWrapped = true;
    root.renderRollingMer = wrapped;
  }

  function boot() {
    WRAPPED.forEach(wrap);
    wrapMerWidget();
    if (root.addEventListener) {
      root.addEventListener('hashchange', function () {
        var hash = (root.location.hash || '').slice(1);
        var card = hash && document.getElementById('report-' + hash);
        if (card && card.classList.contains('rq-folded')) {
          unfold();
          if (typeof root.openFromHash === 'function') root.openFromHash();
        }
      });
    }
    if (typeof document !== 'undefined' && document.readyState === 'loading') {
      // Registered before the template's own DOMContentLoaded loader, so its first paint is already wrapped.
      document.addEventListener('DOMContentLoaded', function () { WRAPPED.forEach(wrap); wrapMerWidget(); schedule(); });
    }
    schedule();
    setTimeout(schedule, 1500);
  }

  var api = {
    CHANNELS: CHANNELS, money: money, stampET: stampET, dayLabel: dayLabel, series: series,
    baselines: baselines, assess: assess, checks: checks, chip: chip, apply: apply,
    longDate: longDate, merHeader: merHeader, rolling: rolling, rollingDist: rollingDist, windowLabel: windowLabel, windowNote: windowNote, WINDOW_DAYS: WINDOW_DAYS,
    pulseAds: pulseAds, pulseChannels: pulseChannels, pulseSummary: pulseSummary, piesHtml: piesHtml
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ReportQuality = api;
  if (typeof document !== 'undefined') boot();
})(typeof window !== 'undefined' ? window : globalThis);
