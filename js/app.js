/* MarketPilot AI — app shell: routing, shared state, scan cache. */
(function () {
  var main = document.getElementById('main');
  var cleanup = null;
  var scanCache = {};

  var App = window.App = {
    api: MPApi.create(),
    tf: MPApi.LS.get('tf', '1h'),
    threshold: 45,
    lastSymbol: null,
    scannerMarket: 'all',

    /** Scans every market the current mode supports; cached for 2 minutes per timeframe. */
    scan: function (tf, force) {
      var hit = scanCache[tf];
      if (!force && hit && Date.now() - hit.at < 120000) return hit.promise;
      var p = App.api.scan(tf, MP_MARKETS);
      scanCache[tf] = { at: Date.now(), promise: p };
      p.catch(function () { delete scanCache[tf]; });
      return p;
    },
    invalidate: function (settingsToo) {
      scanCache = {};
      if (settingsToo) { App.api._opts = null; loadThreshold(); }
    },
    reconnect: function () {
      App.api = MPApi.create();
      App.invalidate(true);
      renderConn();
      App.route();
    },
    route: function () {
      MPApi.LS.set('tf', App.tf);
      var parts = (location.hash || '#/overview').replace(/^#\/?/, '').split('/');
      var view = Views[parts[0]] ? parts[0] : 'overview';
      document.querySelectorAll('.tabs a').forEach(function (a) {
        if (a.dataset.view === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      });
      if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { /* chart already gone */ } }
      main.innerHTML = '';
      main.className = 'view-' + view;
      cleanup = Views[view](main, parts.slice(1).map(decodeURIComponent));
    }
  };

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
