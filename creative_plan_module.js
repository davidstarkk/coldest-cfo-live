/* =====================================================================
   COLDEST · META CREATIVE PLAN — the week at a glance (David 12/14)
   ---------------------------------------------------------------------
   "How many winning ads do we have, how many more do we need to get to
   each goal of spend, our Meta ROAS and the goal, behind or ahead, in a
   compact visual that shows the plan forward each week."

   Draws ads_throttle/creative_plan.json exactly as the data repo built it
   (davidstarkk/coldest-cfo-dashboard, cfo_backend/creative_volume.py
   write_plan → lib/publish_live_feeds.sh; contract docs/GROK_LOOP.md).
   That file is Meta-only and published outside the Shopify-gated mer
   snapshot, so it stays current when growth_brief.json does not.

   Nothing is computed here: every count, gap, read (behind / on pace /
   ahead, short / over, band) and line comes from the feed. Bar widths are
   only the feed's two numbers drawn against each other. A value the feed
   does not carry is a dash. Used by daily_onepage_module.js (the as-of
   day card) and growth_module.js (GROWTH 9b). No DOM work at load.
   ===================================================================== */
(function (root) {
  'use strict';

  var FEED = 'ads_throttle/creative_plan.json';
  var STATUS = { no_feed: 'Feed not pulled yet', insufficient_data: 'Not enough data yet', stale: 'Feed is old' };
  var WINNERS = { behind: ['Behind', 'cp-warn'], on_pace: ['On pace', 'cp-good'], ahead: ['Ahead', 'cp-good'] };
  var PACE = { not_started: ['Week starts', 'cp-muted'], short: ['Behind pace', 'cp-warn'], on_pace: ['On pace', 'cp-good'], over: ['Over pace', 'cp-warn'] };
  var WEEK = { short: ['Short', 'cp-warn'], on_pace: ['On pace', 'cp-good'], over: ['Over', 'cp-warn'] };
  var BAND = { raise: ['Raise band', 'cp-good'], hold: ['Hold band', 'cp-muted'], cut: ['Cut band', 'cp-bad'] };

  function num(v) { if (v == null || v === '') return null; var n = Number(v); return Number.isFinite(n) ? n : null; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; });
  }
  function int(v) { var n = num(v); return n == null ? '—' : Math.round(n).toLocaleString('en-US'); }
  function signed(v) { var n = num(v); return n == null ? '—' : (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('en-US'); }
  function usd(v) {
    var n = num(v); if (n == null) return '—';
    return n >= 1000 ? '$' + (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1) + 'k' : '$' + Math.round(n).toLocaleString('en-US');
  }
  function x(v) { var n = num(v); return n == null ? '—' : n.toFixed(2) + 'x'; }
  function md(d) { return d ? String(d).slice(5).replace('-', '/') : '—'; }
  function pill(p) { return p ? '<span class="cp-pill ' + p[1] + '">' + esc(p[0]) + '</span>' : ''; }
  function pct(a, b, cap) {
    a = num(a); b = num(b);
    if (a == null || !b) return 0;
    return Math.max(0, Math.min(100, a / b * 100 / (cap || 1)));
  }

  /* A bar of the feed's `value` on a track of `scale`, with optional ticks [{at, label}]. */
  function meter(value, scale, tone, ticks, title) {
    var w = pct(value, scale);
    return '<div class="cp-meter ' + (tone || 'cp-muted') + '"' + (title ? ' title="' + esc(title) + '"' : '') + '><i style="width:' + w.toFixed(1) + '%"></i>' +
      (ticks || []).map(function (t) {
        var at = pct(t.at, scale);
        return '<b style="left:' + at.toFixed(1) + '%"' + (t.label ? ' data-l="' + esc(t.label) + '"' : '') + '></b>';
      }).join('') + '</div>';
  }

  function tile(label, value, sub, bar, p) {
    return '<div class="cp-tile"><div class="cp-label">' + esc(label) + '</div><div class="cp-value">' + value + ' ' + pill(p) + '</div>' + bar +
      '<div class="cp-sub">' + sub + '</div></div>';
  }

  function tiles(pl) {
    var wn = pl.winners_now, r = pl.meta_roas || {}, tw = pl.this_week || {}, nw = pl.new_winners;
    var out = [];
    // David 12/14: "the biggest goal is to create winners… it doesn't matter what they are" — so it leads.
    if (nw) {
      var nr = WINNERS[nw.read];
      out.push(tile('New winners last week', int(nw.got) + '<small> / ' + (num(nw.needed_week) == null ? '—' : num(nw.needed_week).toFixed(1)) + ' needed a week</small>',
        int(nw.new_creatives) + ' new creatives · ' + int(nw.duplicates) + ' duplicates of our winners · week of ' + md(nw.week),
        meter(nw.got, Math.max(num(nw.got) || 0, num(nw.needed_week) || 0), nr && nr[1], [{ at: nw.needed_week, label: 'need' }],
          int(nw.got) + ' ads reached $350+ in a week for the first time vs ' + nw.needed_week + ' needed'), nr));
    }
    if (wn) {
      var wr = WINNERS[wn.read];
      var gap = num(wn.vs_need);
      out.push(tile('Winning Meta ads now', int(wn.count) + '<small> / ' + int(wn.needed) + ' needed</small>',
        (gap == null ? '' : (gap < 0 ? int(-gap) + ' short' : gap > 0 ? int(gap) + ' over' : 'exactly the need') + ' · ') + 'at ' + usd(wn.spend_per_day) + '/day · ' + md(wn.since) + '–' + md(wn.until),
        meter(wn.count, Math.max(num(wn.count) || 0, num(wn.needed) || 0), wr && wr[1], [{ at: wn.needed, label: 'need' }],
          int(wn.count) + ' winning ads ($350+ in 7 days) vs ' + int(wn.needed) + ' needed'), wr));
    } else {
      out.push(tile('Winning Meta ads now', '—', 'no 7-day window with a known spend yet', '', null));
    }
    var scale = Math.max(4, Math.ceil((num(r.now) || 0) + 0.5));
    var b = BAND[r.band];
    out.push(tile('Meta ROAS, 7 days', x(r.now) + '<small> vs ' + x(r.hold_line) + ' hold line</small>',
      'hold ' + x(r.hold_line) + ' · raise ' + x(r.raise_line) + (r.as_of ? ' · as of ' + md(r.as_of) : ''),
      meter(r.now, scale, b && b[1], [{ at: r.hold_line, label: x(r.hold_line) }, { at: r.raise_line, label: x(r.raise_line) }],
        'Meta platform ROAS ' + x(r.now) + '; hold line ' + x(r.hold_line) + ', raise line ' + x(r.raise_line)), b));
    var tp = PACE[tw.read];
    out.push(tile('Ads to launch this week', int(tw.launched) + '<small> / ' + int(tw.target) + '</small>',
      md(tw.week) + '–' + md(tw.week_ends) + ' · ' + int(tw.left) + ' left' + (num(tw.expected_by_now) == null ? '' : ' · ' + int(tw.expected_by_now) + ' expected by ' + md(tw.through)),
      meter(tw.launched, tw.target, tp && tp[1], num(tw.expected_by_now) == null ? [] : [{ at: tw.expected_by_now, label: 'by now' }],
        int(tw.launched) + ' launched of ' + int(tw.target) + ' this week'), tp));
    return '<div class="cp-tiles">' + out.join('') + '</div>';
  }

  function ladder(pl, wn) {
    var goals = pl.goals || [];
    if (!goals.length) return '';
    var top = goals.reduce(function (m, g) { return Math.max(m, num(g.winners_needed) || 0); }, num(wn && wn.count) || 0);
    var rows = goals.map(function (g) {
      var sb = BAND[g.meta_roas_seen_band];
      var bar = meter(wn ? wn.count : null, top, g.reached ? 'cp-good' : 'cp-warn', [{ at: g.winners_needed }],
        int(wn && wn.count) + ' winners now vs ' + int(g.winners_needed) + ' needed');
      var gap = g.reached ? '<span class="cp-good-t">reached</span>' : signed(g.winners_gap);
      return '<tr' + (g.current ? ' class="cp-now"' : '') + '><td class="cp-left">' + usd(g.spend_per_day) + '/day' + (g.current ? '<span class="cp-tag">now</span>' : '') +
        (g.extrapolated ? '<span class="cp-s">beyond spend seen</span>' : '') +
        '<div class="cp-narrow"><span class="cp-s">needs ' + int(g.winners_needed) + ' · ' + gap + '</span>' + bar + '</div></td>' +
        '<td class="cp-left cp-bar cp-wide">' + bar + '</td>' +
        '<td class="cp-wide">' + int(g.winners_needed) + '</td>' +
        '<td class="cp-wide">' + gap + '</td>' +
        '<td>' + int(g.ads_to_build) + '</td>' +
        '<td>' + int(g.ads_per_week_while_building) + '</td>' +
        '<td>' + int(g.ads_per_week_to_hold) + '</td>' +
        '<td class="cp-wide">' + (num(g.new_winners_week) == null ? '—' : num(g.new_winners_week).toFixed(1)) + '</td>' +
        '<td>' + (num(g.meta_roas_seen) == null ? '—<span class="cp-s">not seen</span>' : x(g.meta_roas_seen) + '<span class="cp-s">' + int(g.meta_roas_seen_weeks) + ' wks' +
          (sb ? ' · ' + esc(sb[0].replace(' band', '').toLowerCase()) : '') + '</span>') + '</td></tr>';
    });
    var bw = num(goals[0].build_weeks);
    return '<div class="cp-h">Goal ladder</div><div class="cp-scroll"><table class="cp-table"><thead><tr><th class="cp-left">Spend goal</th><th class="cp-left cp-wide">Winners now vs need</th>' +
      '<th class="cp-wide">Winners needed</th><th class="cp-wide">Gap</th><th>Ads to build</th><th>Ads a week' + (bw ? ', ' + int(bw) + ' wks' : '') + '</th><th title="Ads to launch a week to hold the goal once it is reached">Then a week</th><th class="cp-wide">New winners / wk</th>' +
      '<th title="Pooled Meta ROAS of past weeks within ±20% of this spend">ROAS seen</th></tr></thead><tbody>' +
      rows.join('') + '</tbody></table></div>' + roasNote(pl.roas_vs_spend);
  }

  /* David 12/14: "as we increase spend our ROAS goes down, is that necessarily true?" — the measured answer. */
  function roasNote(rv) {
    if (!rv || !(rv.by_spend || []).length) return '';
    var bands = rv.by_spend.map(function (b) {
      var label = !num(b.from) ? 'under ' + usd(b.to) : b.to == null ? usd(b.from) + '+' : usd(b.from) + '–' + usd(b.to);
      return label + ' ' + x(b.meta_roas) + ' (' + int(b.weeks) + ' wks)';
    });
    return '<p class="cp-note"><b>Meta ROAS by spend, ' + int(rv.weeks) + ' weeks:</b> ' + esc(bands.join(' · ')) + '. ' + esc(rv.note || '') + '</p>';
  }

  function strip(pl) {
    var weeks = (pl.weeks || []).slice();
    var tw = pl.this_week;
    var cols = weeks.map(function (w) {
      var p = WEEK[w.read];
      return '<div class="cp-wk" title="' + esc('Week of ' + md(w.week) + ': ' + int(w.launched) + ' launched vs ' + int(w.needed) + ' needed; ' + int(w.winners) + ' winners vs ' + int(w.winners_needed) +
        ' needed; Meta ROAS ' + x(w.meta_roas)) + '"><div class="cp-wk-d">' + esc(md(w.week)) + '</div><div class="cp-wk-n">' + int(w.launched) + '<small>/' + int(w.needed) + '</small></div>' +
        meter(w.launched, (num(w.needed) || 0) * 2, p && p[1], [{ at: w.needed }]) + '<div class="cp-wk-s">' + pill(p) + '</div><div class="cp-wk-s">' + int(w.winners) + '/' + int(w.winners_needed) +
        ' winners</div></div>';
    });
    if (tw && tw.week) {
      var p = PACE[tw.read];
      cols.push('<div class="cp-wk cp-wk-now"><div class="cp-wk-d">' + esc(md(tw.week)) + ' · now</div><div class="cp-wk-n">' + int(tw.launched) + '<small>/' + int(tw.target) + '</small></div>' +
        meter(tw.launched, (num(tw.target) || 0) * 2, p && p[1], [{ at: tw.target }]) + '<div class="cp-wk-s">' + pill(p) + '</div><div class="cp-wk-s">' + int(tw.left) + ' left</div></div>');
    }
    if (!cols.length) return '';
    return '<div class="cp-h">Ads launched vs needed, week by week <span class="cp-s-inline">bar to 2× the need; the tick is the need</span></div><div class="cp-strip">' + cols.join('') + '</div>';
  }

  function studiosLine(s) {
    if (!s) return '';
    var parts = [];
    if (num(s.winners_now) != null) parts.push(int(s.winners_now) + ' of the winning ads now' + (num(s.share_of_winners_now_pct) == null ? '' : ' (' + s.share_of_winners_now_pct + '%)'));
    if (s.status === 'ok') parts.push(int(s.launched_4w) + ' of ' + int(s.launched_4w_all) + ' ads launched in the last 4 weeks' + (num(s.share_of_launches_4w_pct) == null ? '' : ' (' + s.share_of_launches_4w_pct + '%)'));
    else parts.push('launch share: ' + (STATUS[s.status] || s.status || '—'));
    return '<p class="cp-note"><b>Coldest Studios</b> by ad name: ' + esc(parts.join(' · ')) + '. ' + esc(s.how || '') + '</p>';
  }

  /* opts.compact: the day card (tiles + ladder + strip, no Studios / basis notes). */
  function planHtml(doc, opts) {
    opts = opts || {};
    if (!doc) return '';
    var why = STATUS[doc.status];
    var pl = doc.plan;
    if (!pl || (doc.status !== 'ok' && doc.status !== 'stale')) {
      return '<p class="cp-note">' + esc(why || doc.status || 'Not readable') + (doc.why ? ' — ' + esc(doc.why) : '') + '</p>';
    }
    var html = (doc.status === 'stale' ? '<p class="cp-note cp-warn-t">' + esc(why) + ': last full week ' + esc(md(doc.as_of_week)) + '.</p>' : '') +
      tiles(pl) + ladder(pl, pl.winners_now) + strip(pl);
    if (!opts.compact) html += studiosLine(pl.studios);
    html += '<p class="cp-note">' + esc(pl.note || '') + ' A winner is an ad with $350+ of Meta spend in 7 days. Advisory; nothing here changes a budget.</p>';
    return '<div class="cp">' + html + '</div>';
  }

  var CSS = [
    '.cp{margin-top:4px}',
    '.cp-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin:6px 0 12px}',
    '.cp-tile{background:var(--surface,#131328);border:1px solid var(--border,#252548);border-radius:8px;padding:10px 12px}',
    '.cp-label{font-size:.6rem;letter-spacing:.1em;text-transform:uppercase;color:var(--text-dim,#5c5c7a);font-weight:600}',
    '.cp-value{font-size:1.35rem;font-weight:700;color:var(--text,#e8e8f0);margin:2px 0 6px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
    '.cp-value small{font-size:.72rem;font-weight:500;color:var(--text-muted,#8888a8)}',
    '.cp-sub{font-size:.66rem;color:var(--text-muted,#8888a8);margin-top:14px;line-height:1.4}',
    '.cp-meter{position:relative;height:8px;border-radius:4px;color:var(--text-dim,#5c5c7a);background:color-mix(in srgb,currentColor 22%,transparent)}',
    '.cp-meter i{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:currentColor}',
    '.cp-meter b{position:absolute;top:-3px;bottom:-3px;width:0;border-left:1.5px dashed var(--text-muted,#8888a8)}',
    '.cp-meter b[data-l]::after{content:attr(data-l);position:absolute;top:13px;left:-12px;font-size:.55rem;font-weight:600;color:var(--text-muted,#8888a8);white-space:nowrap}',
    '.cp-meter.cp-good{color:var(--green,#22c55e)}.cp-meter.cp-warn{color:var(--yellow,#f59e0b)}.cp-meter.cp-bad{color:var(--red,#ef4444)}.cp-meter.cp-muted{color:var(--cyan,#00d4d4)}',
    '.cp-pill{display:inline-block;font-size:.56rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;padding:2px 7px;border-radius:10px;border:1px solid currentColor;line-height:1.4}',
    '.cp-pill.cp-good{color:var(--green,#22c55e)}.cp-pill.cp-warn{color:var(--yellow,#f59e0b)}.cp-pill.cp-bad{color:var(--red,#ef4444)}.cp-pill.cp-muted{color:var(--text-muted,#8888a8)}',
    '.cp-h{font-size:.62rem;letter-spacing:.1em;text-transform:uppercase;color:var(--text-dim,#5c5c7a);font-weight:700;margin:12px 0 6px}',
    '.cp-s-inline{text-transform:none;letter-spacing:0;font-weight:400;margin-left:6px}',
    '.cp-scroll{overflow-x:auto}',
    '.cp-table{width:100%;border-collapse:collapse;font-size:.76rem}',
    '.cp-table th,.cp-table td{padding:6px 7px;text-align:right;border-bottom:1px solid rgba(37,37,72,.6);vertical-align:middle;white-space:nowrap}',
    '.cp-table th{font-size:.56rem;letter-spacing:.06em;text-transform:uppercase;color:var(--text-dim,#5c5c7a);white-space:normal;vertical-align:bottom}',
    '.cp-table .cp-left{text-align:left}',
    '.cp-table td.cp-bar{min-width:80px;width:15%}',
    '.cp-table tr.cp-now td{background:rgba(0,212,212,.05);font-weight:700}',
    '.cp-tag{margin-left:6px;font-size:.55rem;letter-spacing:.08em;text-transform:uppercase;color:var(--cyan,#00d4d4)}',
    '.cp-s{display:block;font-size:.6rem;color:var(--text-dim,#5c5c7a);font-weight:400}',
    '.cp-good-t{color:var(--green,#22c55e)}.cp-warn-t{color:var(--yellow,#f59e0b)}',
    '.cp-strip{display:grid;grid-template-columns:repeat(auto-fit,minmax(88px,1fr));gap:8px}',
    '.cp-wk{border:1px solid var(--border,#252548);border-radius:6px;padding:7px 8px}',
    '.cp-wk-now{border-color:var(--cyan,#00d4d4)}',
    '.cp-wk-d{font-size:.58rem;letter-spacing:.06em;color:var(--text-dim,#5c5c7a);font-weight:600;text-transform:uppercase}',
    '.cp-wk-n{font-size:.95rem;font-weight:700;margin:1px 0 4px}.cp-wk-n small{font-size:.62rem;color:var(--text-muted,#8888a8);font-weight:500}',
    '.cp-wk-s{font-size:.6rem;color:var(--text-muted,#8888a8);margin-top:5px}',
    '.cp-note{font-size:.7rem;color:var(--text-muted,#8888a8);line-height:1.5;margin:10px 0 0}',
    '.cp-narrow{display:none}',
    '@media (max-width:720px){.cp-table .cp-wide{display:none}.cp-narrow{display:block;min-width:96px}.cp-narrow .cp-meter{margin:4px 0 2px}' +
      '.cp-table th{white-space:normal;vertical-align:bottom}.cp-table th,.cp-table td{padding:6px 5px}}'
  ].join('\n');

  function injectCss() {
    if (typeof document === 'undefined' || document.getElementById('cp-module-css')) return;
    var st = document.createElement('style'); st.id = 'cp-module-css'; st.textContent = CSS; document.head.appendChild(st);
  }

  var cache = null;
  function load() {
    if (!cache) {
      cache = (typeof fetch === 'function' ? fetch(FEED, { cache: 'no-store' }).then(function (res) { return res.ok ? res.json() : null; }) : Promise.resolve(null))
        .catch(function () { return null; });
    }
    return cache;
  }

  var api = { FEED: FEED, planHtml: planHtml, injectCss: injectCss, load: load, CSS: CSS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CreativePlan = api;
})(typeof window !== 'undefined' ? window : globalThis);
