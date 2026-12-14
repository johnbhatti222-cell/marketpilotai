/* MarketPilot AI — data access.
 *
 * Two interchangeable clients with the same methods:
 *   RemoteApi — the Google Apps Script backend (all four markets, shared Sheets database).
 *   DemoApi   — runs fully in the browser: crypto candles from Binance's public API and a
 *               paper account in localStorage. Used until a backend is connected.
 */
(function () {
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem('mp.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { localStorage.setItem('mp.' + k, JSON.stringify(v)); }
  };

  function withTimeout(promise, ms) {
    return Promise.race([promise, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('The request timed out. Try again.')); }, ms); })]);
  }

  /**
   * Stale-while-revalidate: if a saved copy exists, hand it to onCache straight away
   * (so pages paint instantly), then fetch fresh data and save it for next time.
   */
  var memo = {};
  function swr(key, onCache, fetchFn) {
    var saved = memo[key] || LS.get('cache.' + key, null);
    if (saved && typeof onCache === 'function') {
      try { onCache(saved.data, saved.at); } catch (e) { /* a bad cached copy must not block the fetch */ }
    }
    return fetchFn().then(function (data) { save(key, data); return data; });
  }
  function save(key, data) {
    var entry = { at: Date.now(), data: data };
    memo[key] = entry;
    try { LS.set('cache.' + key, entry); } catch (e) { /* storage full: memory copy still helps */ }
  }

  /* ---------------- Remote (Apps Script) ---------------- */
  function RemoteApi(url, token) { this.url = url; this.token = token; this.mode = 'remote'; }

  RemoteApi.prototype.get = function (action, params) {
    var q = new URLSearchParams(Object.assign({ action: action, token: this.token }, params || {}));
    return withTimeout(fetch(this.url + '?' + q.toString(), { redirect: 'follow' }), MP_CONFIG.REQUEST_TIMEOUT_MS)
      .then(parse);
  };
  RemoteApi.prototype.post = function (action, body) {
    var payload = JSON.stringify(Object.assign({ action: action, token: this.token }, body || {}));
    return withTimeout(fetch(this.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: payload, redirect: 'follow' }), MP_CONFIG.REQUEST_TIMEOUT_MS)
      .then(parse);
  };
  function parse(res) {
    return res.text().then(function (text) {
      var json;
      try { json = JSON.parse(text); } catch (e) {
        throw new Error('The backend did not return JSON. Check the web-app URL ends in /exec and access is set to "Anyone".');
      }
      if (!json.ok) throw new Error(json.error || 'Request failed.');
      return json.data;
    });
  }

  RemoteApi.prototype.ping = function () { return this.get('ping'); };
  RemoteApi.prototype.candles = function (symbol, tf, limit) {
    return this.get('candles', { symbol: symbol, tf: tf, limit: limit || 500 });
  };
  RemoteApi.prototype.analyze = function (symbol, tf) { return this.get('analyze', { symbol: symbol, tf: tf }); };
  /** All instruments from the backend's pre-computed snapshot: one fast call. */
  RemoteApi.prototype.scan = function (tf, force, onCache) {
    var self = this;
    return swr('r.scan.' + tf, onCache && function (d) { onCache(d.results, d.at); }, function () {
      return self.get('scan', { tf: tf, all: 1, fresh: force ? 1 : '' });
    }).then(function (d) { return d; });
  };
  /** Account, scanner snapshot, signal log and equity curve in a single round trip. */
  RemoteApi.prototype.dashboard = function (tf, onCache) {
    var self = this;
    return swr('r.dash.' + tf, onCache, function () { return self.get('dashboard', { tf: tf }); })
      .then(function (d) {
        // the dashboard carries the full scanner snapshot: save it so the Scanner page opens instantly too
        save('r.scan.' + tf, { timeframe: tf, at: d.scan.at, results: d.scan.results });
        save('r.account', d.account);
        return d;
      });
  };
  RemoteApi.prototype.account = function (onCache) {
    var self = this;
    return swr('r.account', onCache, function () { return self.get('account'); });
  };
  RemoteApi.prototype.trades = function (onCache) {
    var self = this;
    return swr('r.trades', onCache && function (d) { onCache(d.trades); }, function () { return self.get('trades'); })
      .then(function (d) { return d.trades; });
  };
  RemoteApi.prototype.signals = function (limit) { return this.get('signals', { limit: limit || 50 }).then(function (d) { return d.signals; }); };
  RemoteApi.prototype.equity = function () { return this.get('equity').then(function (d) { return d.points; }); };
  RemoteApi.prototype.settings = function () { return this.get('settings'); };
  RemoteApi.prototype.saveSettings = function (settings, secrets) { return this.post('saveSettings', { settings: settings, secrets: secrets }); };
  RemoteApi.prototype.saveWatchlist = function (symbols) { return this.post('saveWatchlist', { symbols: symbols }); };
  RemoteApi.prototype.placeOrder = function (o) { return this.post('placeOrder', o); };
  RemoteApi.prototype.closeTrade = function (id) { return this.post('closeTrade', { id: id }); };
  RemoteApi.prototype.resetAccount = function (bal) { return this.post('resetAccount', { initialBalance: bal }); };
  RemoteApi.prototype.runScanner = function () { return this.post('runScanner'); };
  RemoteApi.prototype.strategyOpts = function () {
    var self = this;
    if (self._opts) return Promise.resolve(self._opts);
    return self.settings().then(function (d) {
      self._opts = { threshold: d.settings.signalThreshold, slAtr: d.settings.slAtr, rr: d.settings.rewardRisk, riskPct: d.settings.riskPct };
      return self._opts;
    }).catch(function () { return {}; });
  };

  /* ---------------- Demo (browser only) ---------------- */
  var BINANCE_HOSTS = ['https://api.binance.com', 'https://data-api.binance.vision'];
  var BINANCE_TF = { '15m': '15m', '1h': '1h', '4h': '4h', '1d': '1d' };

  function DemoApi() { this.mode = 'demo'; this.cache = {}; }

  DemoApi.prototype.supports = function (symbol) { var i = mpInstrument(symbol); return !!(i && i.binance); };

  DemoApi.prototype.candles = function (symbol, tf, limit) {
    var inst = mpInstrument(symbol);
    if (!inst || !inst.binance) {
      return Promise.reject(new Error('Demo mode covers crypto only. Connect the Apps Script backend in Settings for forex, gold and stocks.'));
    }
    var key = symbol + tf, hit = this.cache[key];
    if (hit && Date.now() - hit.at < 60000) return Promise.resolve(hit.data);
    var self = this;
    var path = '/api/v3/klines?symbol=' + inst.binance + '&interval=' + BINANCE_TF[tf] + '&limit=' + Math.min(limit || 500, 1000);
    function attempt(i) {
      return fetch(BINANCE_HOSTS[i] + path).then(function (r) {
        if (!r.ok) throw new Error('Binance HTTP ' + r.status);
        return r.json();
      }).catch(function (e) {
        if (i + 1 < BINANCE_HOSTS.length) return attempt(i + 1);
        throw new Error('Could not load ' + symbol + ' from Binance (' + e.message + ').');
      });
    }
    return attempt(0).then(function (rows) {
      var data = {
        symbol: symbol, tf: tf, source: 'binance',
        candles: rows.map(function (k) { return { t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] }; })
      };
      self.cache[key] = { at: Date.now(), data: data };
      return data;
    });
  };

  DemoApi.prototype.strategyOpts = function () {
    var s = this.localSettings();
    return Promise.resolve({ threshold: s.signalThreshold, slAtr: s.slAtr, rr: s.rewardRisk, riskPct: s.riskPct });
  };

  DemoApi.prototype.analyze = function (symbol, tf) {
    var self = this;
    return Promise.all([this.candles(symbol, tf, 500), this.strategyOpts()]).then(function (r) {
      var d = r[0], inst = mpInstrument(symbol);
      var a = mpAnalyze(mpClosedCandles(d.candles, tf), r[1]);
      a.symbol = symbol; a.name = inst.name; a.market = inst.market; a.timeframe = tf; a.source = d.source; a.digits = inst.digits;
      a.lastPrice = d.candles[d.candles.length - 1].c;
      self.lastPrices[symbol] = a.lastPrice;
      return a;
    });
  };
  DemoApi.prototype.lastPrices = {};

  DemoApi.prototype.scan = function (tf, force, onCache) {
    var self = this;
    if (force) Object.keys(self.cache).forEach(function (k) { delete self.cache[k]; });
    return swr('d.scan.' + tf, onCache && function (d) { onCache(d.results, d.at); }, function () {
      return Promise.all(MP_INSTRUMENTS.map(function (i) {
        if (!i.binance) return { symbol: i.symbol, name: i.name, market: i.market, direction: 'NEUTRAL', score: 0, unavailable: true };
        return self.analyze(i.symbol, tf).catch(function (e) {
          return { symbol: i.symbol, name: i.name, market: i.market, direction: 'NEUTRAL', score: 0, error: e.message };
        });
      })).then(function (results) { return { at: Date.now(), timeframe: tf, results: results }; });
    });
  };
  DemoApi.prototype.dashboard = function (tf, onCache) {
    var self = this;
    return swr('d.dash.' + tf, onCache, function () {
      return Promise.all([self.account(), self.scan(tf)]).then(function (r) {
        return { serverTime: Date.now(), account: r[0], scan: r[1], signals: [], equity: [] };
      });
    });
  };

  DemoApi.prototype.localSettings = function () {
    return Object.assign({ initialBalance: MP_CONFIG.DEMO_STARTING_BALANCE, riskPct: 1, signalThreshold: 45, slAtr: 1.5, rewardRisk: 2 }, LS.get('demoSettings', {}));
  };
  DemoApi.prototype.settings = function () {
    return Promise.resolve({ settings: this.localSettings(), secrets: {}, watchlist: [] });
  };
  DemoApi.prototype.saveSettings = function (settings) {
    var s = Object.assign(this.localSettings(), settings || {});
    LS.set('demoSettings', s);
    return Promise.resolve({ settings: s });
  };

  DemoApi.prototype.tradesSync = function () { return LS.get('demoTrades', []); };

  /** Applies SL/TP using recent 15m candles, then summarises the account. */
  DemoApi.prototype.account = function (onCache) {
    var self = this;
    if (onCache) {
      var quick = mpAccountSummary(self.localSettings().initialBalance, self.tradesSync(), function (s) { return self.lastPrices[s] || null; });
      onCache(quick);
    }
    var trades = this.tradesSync();
    var open = trades.filter(function (t) { return t.status === 'OPEN'; });
    var symbols = open.map(function (t) { return t.symbol; }).filter(function (s, i, a) { return a.indexOf(s) === i; });
    return Promise.all(symbols.map(function (s) {
      return self.candles(s, '15m', 500).then(function (d) { return [s, d.candles]; }).catch(function () { return [s, []]; });
    })).then(function (pairs) {
      var bars = {};
      pairs.forEach(function (p) { bars[p[0]] = p[1]; });
      trades.forEach(function (t) {
        if (t.status !== 'OPEN' || !bars[t.symbol].length) return;
        var hit = mpCheckExit(t, bars[t.symbol]);
        if (hit) closeLocal(t, hit.price, hit.reason);
      });
      LS.set('demoTrades', trades);
      var last = {};
      Object.keys(bars).forEach(function (s) { if (bars[s].length) last[s] = bars[s][bars[s].length - 1].c; });
      return mpAccountSummary(self.localSettings().initialBalance, trades, function (s) { return last[s] || self.lastPrices[s] || null; });
    });
  };
  function closeLocal(t, price, reason) {
    t.status = 'CLOSED'; t.exitPrice = price; t.closeTime = Date.now(); t.exitReason = reason;
    t.pnl = Math.round(mpPnl(t, price, mpInstrument(t.symbol)) * 100) / 100;
  }

  DemoApi.prototype.trades = function (onCache) {
    var list = this.tradesSync().slice().reverse();
    if (onCache) onCache(list);
    return Promise.resolve(list);
  };
  DemoApi.prototype.signals = function () { return Promise.resolve([]); };
  DemoApi.prototype.equity = function () { return Promise.resolve([]); };

  DemoApi.prototype.placeOrder = function (o) {
    var self = this;
    var inst = mpInstrument(o.symbol);
    return this.candles(o.symbol, '15m', 5).then(function (d) {
      var price = d.candles[d.candles.length - 1].c;
      var side = String(o.side).toUpperCase();
      var sl = o.sl === '' || o.sl == null ? null : Number(o.sl);
      var tp = o.tp === '' || o.tp == null ? null : Number(o.tp);
      var err = mpValidateOrder(side, price, sl, tp);
      if (err) throw new Error(err);
      var trades = self.tradesSync();
      var qty = Number(o.qty);
      if (!(qty > 0)) {
        if (sl === null) throw new Error('Give a quantity, or a stop loss so the position can be sized from risk.');
        var bal = mpAccountSummary(self.localSettings().initialBalance, trades, function () { return null; }).balance;
        qty = mpPositionSize(bal, Number(o.riskPct) || self.localSettings().riskPct, price, sl, inst);
        if (!(qty > 0)) throw new Error('Risk budget is too small for one lot (' + inst.lotStep + ') at this stop distance.');
      }
      var t = { id: 'T-' + Date.now().toString(36), symbol: inst.symbol, market: inst.market, side: side, qty: qty, entry: price,
        sl: sl === null ? '' : mpRound(sl, inst.digits), tp: tp === null ? '' : mpRound(tp, inst.digits),
        openTime: Date.now(), status: 'OPEN', source: 'manual' };
      trades.push(t);
      LS.set('demoTrades', trades);
      return t;
    });
  };
  DemoApi.prototype.closeTrade = function (id) {
    var self = this;
    var trades = this.tradesSync();
    var t = trades.filter(function (x) { return x.id === id && x.status === 'OPEN'; })[0];
    if (!t) return Promise.reject(new Error('That position is already closed.'));
    return this.candles(t.symbol, '15m', 5).then(function (d) {
      closeLocal(t, d.candles[d.candles.length - 1].c, 'Manual');
      LS.set('demoTrades', trades);
      return t;
    });
  };
  DemoApi.prototype.resetAccount = function (bal) {
    LS.set('demoTrades', []);
    if (bal) this.saveSettings({ initialBalance: Number(bal) });
    return Promise.resolve(true);
  };

  /* ---------------- factory ---------------- */
  window.MPApi = {
    LS: LS,
    connection: function () {
      return { url: LS.get('backendUrl', MP_CONFIG.DEFAULT_BACKEND_URL || ''), token: LS.get('apiToken', '') };
    },
    saveConnection: function (url, token) { LS.set('backendUrl', url); LS.set('apiToken', token); },
    /** Seconds between automatic refreshes (0 = off). */
    refreshSeconds: function () { var v = Number(LS.get('refreshSec', 30)); return [0, 10, 30, 60].indexOf(v) >= 0 ? v : 30; },
    liveCrypto: function () { return LS.get('liveCrypto', true) !== false; },
    create: function () {
      var c = this.connection();
      return c.url && c.token ? new RemoteApi(c.url, c.token) : new DemoApi();
    },
    RemoteApi: RemoteApi,
    DemoApi: DemoApi
  };
})();
