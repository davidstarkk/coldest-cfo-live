/* =====================================================================
   COLDEST · NAV CLEANUP
   David 11/03: hide tabs the AD CHANNELS tab and the daily report have
   made redundant. Only the nav button is hidden — every module keeps
   rendering its panel and its data keeps flowing, so a tab comes back by
   deleting its key from HIDDEN. CSS (not DOM removal) so tabs that the ad
   modules insert after this script loads are hidden too, with no
   MutationObserver. If a deep link lands on a hidden tab, fall back to
   DAILY REPORTS.
   ===================================================================== */
(function (root) {
  'use strict';

  var HIDDEN = [
    'cmasm',          // CMASM TABLE
    'analytics',      // ANALYTICS
    'predictive',     // PREDICTIVE
    'scaling',        // SCALING
    'news',           // NEWS
    'monthly_pnl',    // MONTHLY P&L
    'subscriptions',  // SUBSCRIPTIONS (added after page load)
    'chatgpt_ads',    // CHATGPT ADS (static tab in index.html)
    'meta_ads',       // paid_channels_module.js tabs ↓
    'google_ads',
    'bing_ads',
    'reddit_ads',
    'snapchat_ads',
    'pinterest_ads'
  ];
  /* Front-page blocks David 1/1 hid "for now". Their tabs stay and still draw
     the same numbers. Delete a line to bring that block back. */
  var HIDDEN_BLOCKS = [
    'nc-block',       // Ad spend to new customers, last 7 days (new_customers_module.js)
    'ltv-block'       // Customer value vs cost (ltv_module.js)
  ];
  var FALLBACK = 'reports';

  function css(keys) {
    return keys.map(function (k) { return '.tabs .tab[data-tab="' + k + '"]'; }).join(',\n') + '{display:none !important}';
  }

  function blocksCss(ids) {
    return ids.map(function (id) { return 'body #' + id + '{display:none !important}'; }).join('\n');
  }

  function inject() {
    if (document.getElementById('nav-cleanup-style')) return;
    var s = document.createElement('style');
    s.id = 'nav-cleanup-style';
    // Keep the mark with the site header when the daily sync replaces index.html.
    s.textContent = css(HIDDEN) + '\n' + blocksCss(HIDDEN_BLOCKS) +
      '\n.container > h1:first-child::before{content:"";display:inline-block;width:30px;height:30px;' +
      'margin-right:8px;vertical-align:middle;background:url("./coldest-swirl-white.png") no-repeat center/contain}';
    // Phones: Cash Flow's fixed two-column rows ran off the screen.
    s.textContent += '\n@media(max-width:700px){#tab-cashflow [style*="grid-template-columns:2fr 1fr"],' +
      '#tab-cashflow [style*="grid-template-columns:1fr 1fr"]{grid-template-columns:minmax(0,1fr) !important}}';
    document.head.appendChild(s);
  }

  /* index.html calls renderYtdPnl() but nothing defines it, so the tab threw and stayed
     blank. Its data stops on one day in June: say that, and never show it as year to date. */
  function ytdNotice(data) {
    var through = data && /^\d{4}-\d{2}-\d{2}$/.test(data.ytd_through) ? data.ytd_through : null;
    return '<div style="max-width:700px;margin:2rem auto;padding:1.25rem 1.5rem;border:1px solid rgba(255,255,255,.12);border-radius:8px;line-height:1.6">' +
      '<strong>Year-to-date P&amp;L is not available yet.</strong><br>' +
      (through ? 'Its data stops at ' + through + ', so a total here would leave out every month since.' : 'No year-to-date data has been published.') + '</div>';
  }

  /* A hidden tab that is somehow active (deep link, stale state) would
     leave the page on an invisible tab; click DAILY REPORTS instead. */
  function settle() {
    var active = document.querySelector('.tabs .tab.active');
    if (!active || HIDDEN.indexOf(active.getAttribute('data-tab')) === -1) return;
    var fallback = document.querySelector('.tabs .tab[data-tab="' + FALLBACK + '"]');
    if (fallback) fallback.click();
  }

  function boot() {
    inject();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', settle);
    else settle();
    setTimeout(settle, 1500);
  }

  if (typeof document !== 'undefined' && !root.renderYtdPnl) {
    root.renderYtdPnl = function () {
      var el = document.getElementById('tab-ytd_pnl');
      if (el) el.innerHTML = ytdNotice(typeof YTD_PNL_DATA === 'undefined' ? null : YTD_PNL_DATA);
    };
  }

  var api = { HIDDEN: HIDDEN, HIDDEN_BLOCKS: HIDDEN_BLOCKS, blocksCss: blocksCss, FALLBACK: FALLBACK, css: css, ytdNotice: ytdNotice };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.NavCleanup = api;
  if (typeof document !== 'undefined') boot();
})(typeof window !== 'undefined' ? window : globalThis);
