/* MarketPilot AI — app shell: routing, auto-refresh loop, live price binding. */
(function () {
  var main = document.getElementById('main');
  var freshEl = document.getElementById('fresh');
  var cleanup = null;
  var inflight = {};

  // auto-refresh state for the current view
  var refresher = null, lastRun = 0, lastUpdated = 0, busy = false, failed = false;
  var liveOff = null;

  var App = window.App = {
    api: MPApi.create(),
    tf: MPApi.LS.get('tf', '1h'),
    threshold: 45,
    lastSymbol: null,
    scannerMarket: 'all',

    /** Scanner results for every market; concurrent callers share one request. */
    scan: function (tf, force, onCache) {
      var key = tf + (force ? ':f' : '');
      if (inflight[key] && !onCache) return inflight[key];
      var p = App.api.scan(tf, force, onCache && function (results, at) { onCache(results, at); })
        .then(function (d) { return d; });
      inflight[key] = p;
      p.then(function () { delete inflight[key]; }, function () { delete inflight[key]; });
      return p;
    },
    invalidate: function (settingsToo) {
      if (settingsToo) { App.api._opts = null; loadThreshold(); }
    },
    reconnect: function () {
      App.api = MPApi.create();
      App.invalidate(true);
      renderConn();
      App.route();
    },

    /**
     * Registers the current view's refresh function. It runs every N seconds
     * (Settings ▸ Refresh), only while the tab is visible, never twice at once.
     * fn must return a promise.
     */
    every: function (fn) { refresher = fn; lastRun = Date.now(); },
    /** Views call this after painting fresh data; `at` is when the data was produced. */
    markUpdated: function (at) { lastUpdated = at || Date.now(); failed = false; paintFresh(); },
    refreshNow: function () {
      if (!refresher || busy) return Promise.resolve();
      busy = true; lastRun = Date.now(); paintFresh();
      return Promise.resolve().then(refresher).then(function () { failed = false; }, function (e) {
        if (!failed) UI.toast('Refresh failed: ' + (e && e.message ? e.message : e) + ' Retrying automatically.', 'error');
        failed = true; // keep showing the last good data; only announce the first failure
      }).then(function () { busy = false; paintFresh(); });
    },

    /** Streams live crypto prices into elements marked data-live-price / data-live-pnl inside root. */
    bindLive: function (root) {
      if (liveOff) { liveOff(); liveOff = null; }
      var els = root.querySelectorAll('[data-live-price],[data-live-pnl]');
      var symbols = {};
      els.forEach(function (el) { if (Live.supports(el.dataset.sym)) symbols[el.dataset.sym] = true; });
      var list = Object.keys(symbols);
      if (!list.length) return;
      liveOff = Live.ticker(list, function (sym, px) {
        if (App.api.lastPrices) App.api.lastPrices[sym] = px;
        root.querySelectorAll('[data-sym="' + sym + '"]').forEach(function (el) {
          if (el.hasAttribute('data-live-price')) {
            var prev = Number(el.dataset.v);
            el.dataset.v = px;
            el.textContent = UI.price(px, sym);
            if (prev && prev !== px) UI.flash(el, px > prev);
          } else if (el.hasAttribute('data-live-pnl')) {
            var pnl = mpPnl({ side: el.dataset.side, entry: Number(el.dataset.entry), qty: Number(el.dataset.qty) }, px, mpInstrument(sym));
            el.textContent = UI.money(pnl, true);
            el.className = 'r ' + UI.tone(pnl);
          }
        });
      });
    },

    route: function () {
      MPApi.LS.set('tf', App.tf);
      var parts = (location.hash || '#/overview').replace(/^#\/?/, '').split('/');
      var view = Views[parts[0]] ? parts[0] : 'overview';
      document.querySelectorAll('.tabs a').forEach(function (a) {
        if (a.dataset.view === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      });
      if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { /* chart already gone */ } }
      if (liveOff) { liveOff(); liveOff = null; }
      refresher = null; lastUpdated = 0; failed = false; busy = false;
      main.innerHTML = '';
      main.className = 'view-' + view;
      cleanup = Views[view](main, parts.slice(1).map(decodeURIComponent));
      paintFresh();
    }
  };

  function ago(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    if (s < 5) return 'just now';
    if (s < 60) return s + 's ago';
    var m = Math.round(s / 60);
    return m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago';
  }

  function paintFresh() {
    if (!refresher && !lastUpdated) { freshEl.hidden = true; return; }
    freshEl.hidden = false;
    var sec = MPApi.refreshSeconds();
    var text = busy ? 'Updating…' : failed ? 'Update failed' : lastUpdated ? 'Updated ' + ago(Date.now() - lastUpdated) : 'Loading…';
    freshEl.querySelector('.fresh-text').textContent = text;
    freshEl.querySelector('.fresh-mode').textContent = sec ? 'auto ' + sec + 's' : 'auto off';
    freshEl.className = 'fresh' + (busy ? ' busy' : '') + (failed ? ' failed' : '');
  }

  // one 1-second clock drives the label and the refresh schedule
  setInterval(function () {
    paintFresh();
    var sec = MPApi.refreshSeconds();
    if (!sec || !refresher || busy || document.hidden) return;
    if (Date.now() - lastRun >= sec * 1000) App.refreshNow();
  }, 1000);

  document.addEventListener('visibilitychange', function () {
    var sec = MPApi.refreshSeconds();
    if (!document.hidden && sec && refresher && Date.now() - lastRun >= sec * 1000) App.refreshNow();
  });
  freshEl.addEventListener('click', function () { App.refreshNow(); });

  function loadThreshold() {
    App.api.strategyOpts().then(function (o) { if (o && o.threshold) App.threshold = Number(o.threshold); });
  }

  function renderConn() {
    var b = document.getElementById('conn');
    var remote = App.api.mode === 'remote';
    b.className = 'conn ' + (remote ? 'live' : 'demo');
    b.innerHTML = '<span class="dot"></span>' + (remote ? 'Backend connected' : 'Demo mode');
  }
  document.getElementById('conn').addEventListener('click', function () { location.hash = '#/settings'; });

  window.addEventListener('hashchange', App.route);
  renderConn();
  loadThreshold();
  App.route();
})();
