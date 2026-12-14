/* MarketPilot AI — live crypto prices from Binance's public WebSocket (no key, no backend).
 *
 * One combined-stream connection carries every subscription. If both Binance hosts refuse
 * (Binance is blocked in some countries), Live marks itself unavailable and the app keeps
 * using backend prices at the normal refresh rate.
 */
(function () {
  var HOSTS = ['wss://stream.binance.com:9443/stream?streams=', 'wss://data-stream.binance.vision/stream?streams='];
  var hostIdx = 0, blocked = false, gotData = false;
  var ws = null, timer = null, retryTimer = null;
  var subs = {};       // id → { stream, fn }
  var nextId = 1;
  var listeners = [];  // status listeners

  function enabled() { return MPApi.liveCrypto() && !blocked && 'WebSocket' in window; }

  function status() {
    if (!MPApi.liveCrypto()) return 'off';
    if (blocked) return 'blocked';
    if (!streams().length) return 'ready';
    return ws && ws.readyState === 1 && gotData ? 'live' : 'connecting';
  }
  function emit() { var s = status(); listeners.forEach(function (fn) { fn(s); }); }

  function streams() {
    var set = {};
    Object.keys(subs).forEach(function (id) { set[subs[id].stream] = true; });
    return Object.keys(set).sort();
  }

  /** Coalesces several subscribe/unsubscribe calls in one render into one reconnect. */
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(connect, 50);
  }

  function connect() {
    var list = streams();
    var url = list.length ? HOSTS[hostIdx] + list.join('/') : null;
    if (ws && ws._url === url && ws.readyState <= 1) return;
    if (ws) { ws._closing = true; ws.close(); ws = null; }
    clearTimeout(retryTimer);
    if (!url || !enabled()) { emit(); return; }
    var sock = new WebSocket(url);
    sock._url = url;
    var received = false;
    sock.onopen = function () { emit(); };
    sock.onmessage = function (ev) {
      var msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      received = true;
      if (!gotData) { gotData = true; emit(); }
      Object.keys(subs).forEach(function (id) {
        if (subs[id] && subs[id].stream === msg.stream) subs[id].fn(msg.data);
      });
    };
    sock.onclose = function () {
      if (sock._closing) return;
      if (!received) {
        // closed before sending any data (refused, geo-blocked or filtered): try the other host, then give up
        hostIdx++;
        if (hostIdx >= HOSTS.length) { blocked = true; hostIdx = 0; emit(); return; }
        schedule();
        return;
      }
      emit();
      retryTimer = setTimeout(connect, 3000); // dropped after working: reconnect
    };
    ws = sock;
    emit();
  }

  function add(stream, fn) {
    var id = nextId++;
    subs[id] = { stream: stream, fn: fn };
    schedule();
    return function () { delete subs[id]; schedule(); };
  }

  function binanceName(symbol) {
    var inst = mpInstrument(symbol);
    return inst && inst.binance ? inst.binance.toLowerCase() : null;
  }

  window.Live = {
    status: status,
    onStatus: function (fn) { listeners.push(fn); },
    supports: function (symbol) { return enabled() && !!binanceName(symbol); },

    /** fn(symbol, lastPrice) on every 24h mini-ticker update (about once a second). */
    ticker: function (symbols, fn) {
      var offs = [];
      symbols.forEach(function (s) {
        var b = binanceName(s);
        if (!b || !enabled()) return;
        offs.push(add(b + '@miniTicker', function (d) { fn(s, Number(d.c)); }));
      });
      return function () { offs.forEach(function (off) { off(); }); };
    },

    /** fn({ t, o, h, l, c, closed }) on every update of the forming candle. */
    kline: function (symbol, tf, fn) {
      var b = binanceName(symbol);
      if (!b || !enabled()) return function () {};
      return add(b + '@kline_' + tf, function (d) {
        var k = d.k;
        fn({ t: k.t, o: +k.o, h: +k.h, l: +k.l, c: +k.c, closed: !!k.x });
      });
    },

    /** Call after the live-crypto setting changes. */
    reset: function () { blocked = false; hostIdx = 0; gotData = false; schedule(); }
  };
})();
