/* MarketPilot AI — page views. Each view renders into `root` and may return a cleanup function. */
(function () {
  var U = UI;
  var esc = U.esc;

  function loading(text) { return '<p class="muted pad">' + esc(text || 'Loading…') + '</p>'; }
  function errorBox(e) { return '<p class="error pad">' + esc(e && e.message ? e.message : e) + '</p>'; }

  function tfControl(current, id) {
    return '<div class="seg" role="group" aria-label="Timeframe" id="' + id + '">' +
      Object.keys(MP_TIMEFRAMES).map(function (tf) {
        return '<button type="button" data-tf="' + tf + '" aria-pressed="' + (tf === current) + '">' + tf + '</button>';
      }).join('') + '</div>';
  }

  function accountStrip(a) {
    return '<dl class="strip">' +
      '<div><dt>Equity</dt><dd>' + U.money(a.equity) + '</dd></div>' +
      '<div><dt>Balance</dt><dd>' + U.money(a.balance) + '</dd></div>' +
      '<div><dt>Open P&amp;L</dt><dd class="' + U.tone(a.openPnl) + '">' + U.money(a.openPnl, true) + '</dd></div>' +
      '<div><dt>Realised P&amp;L</dt><dd class="' + U.tone(a.realizedPnl) + '">' + U.money(a.realizedPnl, true) + '</dd></div>' +
      '<div><dt>Win rate</dt><dd>' + (a.closedTrades ? U.num(a.winRate, 0) + '%' : '—') + ' <small>' + a.closedTrades + ' closed</small></dd></div>' +
      '</dl>';
  }

  function livePriceCell(v, symbol) {
    return '<td class="r" data-live-price data-sym="' + esc(symbol) + '" data-v="' + (Number(v) || '') + '">' + U.price(v, symbol) + '</td>';
  }

  function positionsTable(list, withClose) {
    if (!list.length) return '<p class="muted pad">No open positions. Open one from <a href="#/chart">Chart &amp; trade</a>.</p>';
    return '<div class="table-wrap"><table><thead><tr><th>Instrument</th><th>Side</th><th class="r">Qty</th><th class="r">Entry</th><th class="r">Mark</th><th class="r">Stop</th><th class="r">Target</th><th class="r">P&amp;L</th>' + (withClose ? '<th></th>' : '') + '</tr></thead><tbody>' +
      list.map(function (p) {
        return '<tr><td><a href="#/chart/' + esc(p.symbol) + '"><b>' + esc(p.symbol) + '</b></a></td><td>' + U.dir(p.side) + '</td>' +
          '<td class="r">' + U.qty(p.qty) + '</td><td class="r">' + U.price(p.entry, p.symbol) + '</td>' + livePriceCell(p.mark, p.symbol) +
          '<td class="r">' + U.price(p.sl, p.symbol) + '</td><td class="r">' + U.price(p.tp, p.symbol) + '</td>' +
          '<td class="r ' + U.tone(p.upnl) + '" data-live-pnl data-sym="' + esc(p.symbol) + '" data-side="' + esc(p.side) + '" data-entry="' + esc(p.entry) + '" data-qty="' + esc(p.qty) + '">' + U.money(p.upnl, true) + '</td>' +
          (withClose ? '<td class="r"><button class="btn small ghost" data-close="' + esc(p.id) + '">Close</button></td>' : '') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  function bindClose(root, after) {
    root.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', function () {
        b.disabled = true; b.textContent = 'Closing…';
        App.api.closeTrade(b.dataset.close).then(function (t) {
          U.toast('Closed ' + t.symbol + ' at ' + U.price(t.exitPrice, t.symbol) + ' · ' + U.money(t.pnl, true), t.pnl >= 0 ? 'ok' : '');
          after();
        }).catch(function (e) { U.toast(e.message, 'error'); b.disabled = false; b.textContent = 'Close'; });
      });
    });
  }

  function scanTable(rows, threshold) {
    if (!rows.length) return '<p class="muted pad">Nothing to show for this filter.</p>';
    return '<div class="table-wrap"><table class="scan"><thead><tr><th>Instrument</th><th class="r">Price</th><th class="meter-col">Confluence score</th><th>Signal</th><th class="r">RSI</th><th class="r">ADX</th><th class="r">Stop</th><th class="r">Target</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var name = '<a href="#/chart/' + esc(r.symbol) + '"><b>' + esc(r.symbol) + '</b></a><small>' + esc(r.name || '') + ' · ' + U.marketLabel(r.market) + '</small>';
        if (r.unavailable) return '<tr class="dim"><td>' + name + '</td><td colspan="7" class="muted">Needs the backend (demo covers crypto)</td></tr>';
        if (r.error) return '<tr class="dim"><td>' + name + '</td><td colspan="7" class="error">' + esc(r.error) + '</td></tr>';
        return '<tr><td>' + name + '</td>' + livePriceCell(r.lastPrice, r.symbol) + '<td class="meter-col">' + U.meter(r.score, threshold) + '</td><td>' + U.dir(r.direction) + '</td>' +
          '<td class="r">' + U.num(r.rsi) + '</td><td class="r">' + U.num(r.adx) + '</td><td class="r">' + U.price(r.sl, r.symbol) + '</td><td class="r">' + U.price(r.tp, r.symbol) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function scoresAge(at) {
    if (!at) return '';
    var min = Math.round((Date.now() - at) / 60000);
    return 'scores ' + (min < 1 ? 'computed just now' : 'computed ' + min + ' min ago');
  }

  function setTfButtons(group, tf) {
    group.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.tf === tf); });
  }

  /* ================= Overview ================= */
  function overview(root) {
    var remote = App.api.mode === 'remote';
    root.innerHTML =
      '<section class="page-head"><h1>Market overview</h1><p class="muted">' +
      (remote ? 'Live from your Apps Script backend. The backend pre-computes scores every 5 minutes; crypto prices tick live.'
        : 'Demo mode: crypto data straight from Binance and a paper account stored in this browser. <a href="#/settings">Connect your backend</a> for forex, gold and stocks.') +
      '</p></section>' +
      '<div id="acct">' + loading('Loading account…') + '</div>' +
      '<div class="grid2">' +
      '<section class="panel"><header><h2>Strongest setups</h2>' + tfControl(App.tf, 'ov-tf') + '</header><div id="setups">' + loading('Scoring instruments…') + '</div><p class="muted small" id="ov-at"></p></section>' +
      '<section class="panel"><header><h2>Open positions</h2><a href="#/trades">Paper account</a></header><div id="positions">' + loading() + '</div></section>' +
      '</div>' +
      (remote ? '<section class="panel"><header><h2>Equity history</h2><span class="muted">hourly snapshots</span></header><div id="eq-msg"></div><div id="eq" class="chart-sm" hidden></div></section>' +
        '<section class="panel"><header><h2>Signal log</h2><span class="muted">fresh signals from the scheduled scanner</span></header><div id="siglog">' + loading() + '</div></section>' : '');

    var chart = null, eqSeries = null, painted = false;

    function paintSetups(scan) {
      var ranked = (scan.results || []).filter(function (r) { return !r.error && !r.unavailable && !r.insufficient; })
        .sort(function (a, b) { return Math.abs(b.score) - Math.abs(a.score); }).slice(0, 6);
      root.querySelector('#setups').innerHTML = ranked.length ? '<ul class="setups">' + ranked.map(function (r) {
        return '<li><a href="#/chart/' + esc(r.symbol) + '"><b>' + esc(r.symbol) + '</b><small>' + U.marketLabel(r.market) + '</small></a>' +
          '<span class="meter-cell">' + U.meter(r.score, App.threshold) + '</span>' + U.dir(r.direction) + '</li>';
      }).join('') + '</ul>' : '<p class="muted pad">No instruments could be scored. Check Settings.</p>';
      root.querySelector('#ov-at').textContent = scoresAge(scan.at);
    }
    function paintEquity(pts) {
      var msg = root.querySelector('#eq-msg'), el = root.querySelector('#eq');
      if (!pts || pts.length < 2) { msg.innerHTML = '<p class="muted">The equity curve appears after the hourly monitor has run twice.</p>'; el.hidden = true; return; }
      msg.innerHTML = ''; el.hidden = false;
      if (!chart) {
        chart = LightweightCharts.createChart(el, U.chartTheme());
        eqSeries = chart.addAreaSeries({ lineColor: U.COLORS.accent, topColor: 'rgba(42,75,215,.18)', bottomColor: 'rgba(42,75,215,0)', lineWidth: 2 });
      }
      eqSeries.setData(pts.map(function (p) { return { time: Math.floor(Date.parse(p.time) / 1000), value: Number(p.equity) }; }));
      chart.timeScale().fitContent();
    }
    function paintSignals(sigs) {
      root.querySelector('#siglog').innerHTML = sigs && sigs.length ? '<div class="table-wrap"><table><thead><tr><th>Time</th><th>Instrument</th><th>Signal</th><th class="r">Score</th><th class="r">Price</th><th class="r">Stop</th><th class="r">Target</th><th>Paper trade</th></tr></thead><tbody>' +
        sigs.map(function (s) {
          return '<tr><td>' + U.when(s.time) + '</td><td><a href="#/chart/' + esc(s.symbol) + '"><b>' + esc(s.symbol) + '</b></a> <small>' + esc(s.timeframe) + '</small></td><td>' + U.dir(s.direction) + '</td>' +
            '<td class="r ' + U.tone(s.score) + '">' + esc(s.score) + '</td><td class="r">' + U.price(s.price, s.symbol) + '</td><td class="r">' + U.price(s.sl, s.symbol) + '</td><td class="r">' + U.price(s.tp, s.symbol) + '</td><td>' + (s.tradeId ? 'Opened' : '—') + '</td></tr>';
        }).join('') + '</tbody></table></div>'
        : '<p class="muted pad">No signals logged yet. The scanner runs every time a bar closes on your scan timeframe.</p>';
    }
    function paint(d) {
      root.querySelector('#acct').innerHTML = accountStrip(d.account);
      root.querySelector('#positions').innerHTML = positionsTable(d.account.positions, false);
      paintSetups(d.scan);
      if (remote) { paintEquity(d.equity); paintSignals(d.signals); }
      App.bindLive(root);
      painted = true;
    }
    function load() {
      return App.api.dashboard(App.tf, painted ? null : paint).then(function (d) {
        paint(d);
        App.markUpdated();
      }).catch(function (e) {
        if (!painted) root.querySelector('#acct').innerHTML = errorBox(e);
        throw e;
      });
    }
    root.querySelector('#ov-tf').addEventListener('click', function (ev) {
      var tf = ev.target.dataset.tf; if (!tf) return;
      App.tf = tf;
      setTfButtons(this, tf);
      root.querySelector('#setups').innerHTML = loading('Scoring instruments…');
      painted = false;
      load().catch(function (e) { U.toast(e.message, 'error'); });
    });
    load().catch(function () {});
    App.every(load);
    return function () { if (chart) chart.remove(); };
  }

  /* ================= Scanner ================= */
  function scanner(root) {
    var market = App.scannerMarket || 'all';
    root.innerHTML =
      '<section class="page-head"><h1>Scanner</h1><p class="muted">Every instrument scored on closed bars. Ticks on the bar mark the ±' + App.threshold + ' signal threshold; a signal also needs the fast EMA on the same side.</p></section>' +
      '<div class="toolbar">' +
      '<div class="seg" role="group" aria-label="Market" id="sc-mkt">' + ['all'].concat(MP_MARKETS).map(function (m) {
        return '<button type="button" data-m="' + m + '" aria-pressed="' + (m === market) + '">' + (m === 'all' ? 'All markets' : U.marketLabel(m)) + '</button>';
      }).join('') + '</div>' + tfControl(App.tf, 'sc-tf') +
      '<button class="btn ghost" id="sc-refresh" type="button">Recalculate now</button><span class="muted small" id="sc-at"></span></div>' +
      '<section class="panel flush"><div id="sc-body">' + loading('Scoring instruments…') + '</div></section>';

    var rows = [], at = 0, painted = false;
    function render() {
      var list = rows.filter(function (r) { return market === 'all' || r.market === market; })
        .sort(function (a, b) { return Math.abs(b.score || 0) - Math.abs(a.score || 0); });
      root.querySelector('#sc-body').innerHTML = scanTable(list, App.threshold);
      root.querySelector('#sc-at').textContent = scoresAge(at);
      App.bindLive(root);
    }
    function take(results, when) { rows = results; at = when; painted = true; render(); }
    function load(force) {
      return App.scan(App.tf, force, painted ? null : take).then(function (d) {
        take(d.results, d.at);
        App.markUpdated();
      }).catch(function (e) {
        if (!painted) root.querySelector('#sc-body').innerHTML = errorBox(e);
        throw e;
      });
    }
    root.querySelector('#sc-mkt').addEventListener('click', function (ev) {
      var m = ev.target.dataset.m; if (!m) return;
      market = App.scannerMarket = m;
      this.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.m === m); });
      render();
    });
    root.querySelector('#sc-tf').addEventListener('click', function (ev) {
      var tf = ev.target.dataset.tf; if (!tf) return;
      App.tf = tf;
      setTfButtons(this, tf);
      painted = false;
      root.querySelector('#sc-body').innerHTML = loading('Scoring instruments…');
      load().catch(function (e) { U.toast(e.message, 'error'); });
    });
    root.querySelector('#sc-refresh').addEventListener('click', function () {
      var b = this; b.disabled = true; b.textContent = 'Recalculating…';
      load(true).catch(function (e) { U.toast(e.message, 'error'); }).then(function () { b.disabled = false; b.textContent = 'Recalculate now'; });
    });
    load().catch(function () {});
    App.every(function () { return load(false); });
  }

  /* ================= Chart & trade ================= */
  function chartView(root, params) {
    var symbol = (params[0] || App.lastSymbol || (App.api.mode === 'demo' ? 'BTCUSD' : 'EURUSD')).toUpperCase();
    if (!mpInstrument(symbol)) symbol = 'BTCUSD';
    App.lastSymbol = symbol;
    var inst = mpInstrument(symbol);
    var tf = App.tf;
    var options = MP_MARKETS.map(function (m) {
      return '<optgroup label="' + U.marketLabel(m) + '">' + MP_INSTRUMENTS.filter(function (i) { return i.market === m; }).map(function (i) {
        var off = App.api.mode === 'demo' && !i.binance;
        return '<option value="' + i.symbol + '"' + (i.symbol === symbol ? ' selected' : '') + (off ? ' disabled' : '') + '>' + i.symbol + ' — ' + esc(i.name) + (off ? ' (backend)' : '') + '</option>';
      }).join('') + '</optgroup>';
    }).join('');

    root.innerHTML =
      '<div class="chart-head"><div><label class="sr" for="ch-sym">Instrument</label><select id="ch-sym" class="sym-select">' + options + '</select>' +
      '<h1 class="sym">' + esc(symbol) + '<span id="ch-price"></span></h1><p class="muted">' + esc(inst.name) + ' · ' + U.marketLabel(inst.market) + ' · <span id="ch-src"></span></p></div>' +
      tfControl(tf, 'ch-tf') + '</div>' +
      '<div class="trade-layout">' +
      '<section class="panel flush chart-panel"><div id="ch-main" class="chart-main"></div><div id="ch-rsi" class="chart-rsi"></div>' +
      '<p class="legend"><span class="sw" style="background:' + U.COLORS.ema1 + '"></span>EMA 21 <span class="sw" style="background:' + U.COLORS.ema2 + '"></span>EMA 55 <span class="sw" style="background:' + U.COLORS.ema3 + '"></span>EMA 200 <span class="sw tri-up"></span>fresh buy <span class="sw tri-down"></span>fresh sell</p></section>' +
      '<aside class="side">' +
      '<section class="panel" id="ch-analysis">' + loading('Analysing…') + '</section>' +
      '<section class="panel" id="ch-ticket"></section>' +
      '</aside></div>';

    var main = null, rsiC = null, cs = null, rsiS = null, emaS = {}, levelLines = [];
    var candles = [], opts = null, analysis = null, balance = null, ticketReady = false;
    var klineOff = null, liveSource = false;
    var toT = function (t) { return Math.floor(t / 1000); };

    root.querySelector('#ch-sym').addEventListener('change', function () { location.hash = '#/chart/' + this.value; });
    root.querySelector('#ch-tf').addEventListener('click', function (ev) {
      if (!ev.target.dataset.tf) return;
      App.tf = ev.target.dataset.tf;
      App.route();
    });

    function setupCharts() {
      main = LightweightCharts.createChart(root.querySelector('#ch-main'), U.chartTheme());
      rsiC = LightweightCharts.createChart(root.querySelector('#ch-rsi'), U.chartTheme({ timeScale: { visible: false } }));
      cs = main.addCandlestickSeries({ upColor: U.COLORS.up, downColor: U.COLORS.down, wickUpColor: U.COLORS.up, wickDownColor: U.COLORS.down, borderVisible: false,
        priceFormat: { type: 'price', precision: inst.digits, minMove: Math.pow(10, -inst.digits) } });
      [['emaFast', U.COLORS.ema1], ['emaSlow', U.COLORS.ema2], ['emaTrend', U.COLORS.ema3]].forEach(function (p) {
        emaS[p[0]] = main.addLineSeries({ color: p[1], lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      });
      rsiS = rsiC.addLineSeries({ color: U.COLORS.accent, lineWidth: 1, priceLineVisible: false });
      [70, 30].forEach(function (v) { rsiS.createPriceLine({ price: v, color: '#b8c1ce', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '' }); });
      main.timeScale().subscribeVisibleLogicalRangeChange(function (range) { if (range) rsiC.timeScale().setVisibleLogicalRange(range); });
    }

    /** Indicators, markers and the signal box; cheap enough to run on every refresh. */
    function recompute() {
      var ind = mpComputeIndicators(candles, opts);
      Object.keys(emaS).forEach(function (k) {
        emaS[k].setData(candles.map(function (c, i) { return ind[k][i] === null ? null : { time: toT(c.t), value: ind[k][i] }; }).filter(Boolean));
      });
      rsiS.setData(candles.map(function (c, i) { return ind.rsi[i] === null ? null : { time: toT(c.t), value: ind.rsi[i] }; }).filter(Boolean));
      var markers = [], sigState = {};
      var closedLen = mpClosedCandles(candles, tf).length;
      for (var i = mpMinBars(opts); i < closedLen; i++) {
        var s = mpScoreAt(candles, ind, i);
        if (mpFreshSignal(sigState, s ? s.direction : 'NEUTRAL')) {
          markers.push(s.direction === 'BUY'
            ? { time: toT(candles[i].t), position: 'belowBar', color: U.COLORS.up, shape: 'arrowUp', text: 'B' }
            : { time: toT(candles[i].t), position: 'aboveBar', color: U.COLORS.down, shape: 'arrowDown', text: 'S' });
        }
      }
      cs.setMarkers(markers);
      var prevKey = analysis ? analysis.time + ':' + analysis.score : '';
      var a = mpAnalyze(mpClosedCandles(candles, tf), opts);
      a.lastPrice = candles[candles.length - 1].c;
      analysis = a;
      if (prevKey !== a.time + ':' + a.score) renderAnalysis();
      setPrice(a.lastPrice);
    }

    function setPrice(px) {
      var el = root.querySelector('#ch-price');
      var prev = Number(el.dataset.v);
      el.dataset.v = px;
      el.textContent = ' ' + U.price(px, symbol);
      if (prev && prev !== px) U.flash(el, px > prev);
    }

    /** Merges newer candles into the series without resetting zoom or scroll. */
    function merge(incoming) {
      if (!candles.length) { candles = incoming.slice(); cs.setData(candles.map(bar)); return; }
      var lastT = candles[candles.length - 1].t;
      incoming.forEach(function (c) {
        if (c.t < lastT) return;
        if (c.t === lastT) candles[candles.length - 1] = c; else { candles.push(c); lastT = c.t; }
        cs.update(bar(c));
      });
      if (candles.length > 1200) candles = candles.slice(-1000);
    }
    function bar(c) { return { time: toT(c.t), open: c.o, high: c.h, low: c.l, close: c.c }; }

    function load() {
      return Promise.all([App.api.candles(symbol, tf, 500), App.api.strategyOpts()]).then(function (r) {
        var first = !candles.length;
        opts = r[1];
        if (first) setupCharts();
        merge(r[0].candles);
        root.querySelector('#ch-src').textContent = 'data: ' + r[0].source + (liveSource ? ' · live ticks: Binance' : '');
        recompute();
        if (first) {
          main.timeScale().setVisibleLogicalRange({ from: candles.length - 150, to: candles.length + 3 });
          renderTicket();
          startLive();
        } else {
          updateEstimate();
        }
        App.markUpdated();
      }).catch(function (e) {
        if (!candles.length) {
          root.querySelector('#ch-analysis').innerHTML = errorBox(e);
          root.querySelector('#ch-main').innerHTML = '';
        }
        throw e;
      });
    }

    /** Crypto: stream the forming candle from Binance so price and P&L estimate update every second. */
    function startLive() {
      if (!Live.supports(symbol)) return;
      liveSource = true;
      root.querySelector('#ch-src').textContent += ' · live ticks: Binance';
      klineOff = Live.kline(symbol, tf, function (k) {
        if (!candles.length) return;
        var last = candles[candles.length - 1];
        var c;
        if (k.t === last.t) c = { t: last.t, o: last.o, h: Math.max(last.h, k.c), l: Math.min(last.l, k.c), c: k.c, v: last.v };
        else if (k.t > last.t) c = { t: k.t, o: k.o, h: k.h, l: k.l, c: k.c, v: 0 };
        else return;
        merge([c]);
        analysis.lastPrice = k.c;
        setPrice(k.c);
        updateEstimate();
        if (k.closed) setTimeout(function () { App.refreshNow(); }, 1500); // a bar closed: the signal may change
      });
    }

    App.api.account().then(function (a) { balance = a.balance; updateEstimate(); }).catch(function () {});
    load().catch(function () {});
    App.every(function () {
      return load().then(function () {
        return App.api.account().then(function (a) { balance = a.balance; updateEstimate(); });
      });
    });

    function renderAnalysis() {
      var a = analysis, box = root.querySelector('#ch-analysis');
      levelLines.forEach(function (l) { cs.removePriceLine(l); });
      levelLines = [];
      if (a.insufficient) { box.innerHTML = '<h2>Signal</h2><p class="muted">' + esc(a.reasons[0]) + '</p>'; return; }
      box.innerHTML = '<header><h2>Signal on last closed ' + esc(tf) + ' bar</h2></header>' +
        '<div class="verdict">' + U.dir(a.direction) + '<span class="meter-cell wide">' + U.meter(a.score, App.threshold) + '</span></div>' +
        (a.direction !== 'NEUTRAL' ? '<dl class="levels"><div><dt>Entry</dt><dd>' + U.price(a.entry, symbol) + '</dd></div><div><dt>Stop</dt><dd class="down">' + U.price(a.sl, symbol) + '</dd></div><div><dt>Target</dt><dd class="up">' + U.price(a.tp, symbol) + '</dd></div></dl>' : '<p class="muted">Score is inside the ±' + App.threshold + ' band or against the EMA trend, so there is no trade setup right now.</p>') +
        '<ul class="reasons">' + a.reasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>' +
        '<p class="muted small">RSI ' + U.num(a.rsi) + ' · ADX ' + U.num(a.adx) + ' · ATR ' + U.price(a.atr, symbol) + '</p>';
      if (a.direction !== 'NEUTRAL') {
        levelLines.push(cs.createPriceLine({ price: a.sl, color: U.COLORS.down, lineWidth: 1, lineStyle: 2, title: 'stop' }));
        levelLines.push(cs.createPriceLine({ price: a.tp, color: U.COLORS.up, lineWidth: 1, lineStyle: 2, title: 'target' }));
      }
    }

    var side = 'BUY';
    function levelsFor(s) {
      var a = analysis, px = a.lastPrice, atr = a.atr || px * 0.01;
      var d = s === 'BUY' ? 1 : -1;
      if (a.direction === s) return { sl: a.sl, tp: a.tp };
      var dist = (opts.slAtr || 1.5) * atr;
      return { sl: px - d * dist, tp: px + d * dist * (opts.rr || 2) };
    }
    function renderTicket() {
      side = analysis.direction === 'SELL' ? 'SELL' : 'BUY';
      var t = root.querySelector('#ch-ticket');
      var step = Math.pow(10, -inst.digits);
      t.innerHTML = '<header><h2>Paper order</h2><span class="muted">fills at market</span></header>' +
        '<form id="ticket" novalidate>' +
        '<div class="seg full" role="group" aria-label="Side" id="tk-side"><button type="button" data-s="BUY">Buy</button><button type="button" data-s="SELL">Sell</button></div>' +
        '<div class="field-row"><label>Risk % of balance<input id="tk-risk" type="number" min="0.1" max="10" step="0.1" value="' + (opts.riskPct || 1) + '"></label>' +
        '<label>or quantity<input id="tk-qty" type="number" min="0" step="' + inst.lotStep + '" placeholder="auto"></label></div>' +
        '<div class="field-row"><label>Stop loss<input id="tk-sl" type="number" step="' + step + '"></label>' +
        '<label>Take profit<input id="tk-tp" type="number" step="' + step + '"></label></div>' +
        '<p class="estimate" id="tk-est"></p>' +
        '<button class="btn primary full" id="tk-go" type="submit"></button></form>';
      function setSide(s) {
        side = s;
        t.querySelectorAll('#tk-side button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.s === s); });
        var lv = levelsFor(s);
        t.querySelector('#tk-sl').value = mpRound(lv.sl, inst.digits);
        t.querySelector('#tk-tp').value = mpRound(lv.tp, inst.digits);
        var go = t.querySelector('#tk-go');
        go.textContent = (s === 'BUY' ? 'Buy ' : 'Sell ') + symbol;
        go.className = 'btn full ' + (s === 'BUY' ? 'buy' : 'sell');
        updateEstimate();
      }
      t.querySelector('#tk-side').addEventListener('click', function (ev) { if (ev.target.dataset.s) setSide(ev.target.dataset.s); });
      ['#tk-risk', '#tk-qty', '#tk-sl', '#tk-tp'].forEach(function (id) { t.querySelector(id).addEventListener('input', updateEstimate); });
      t.querySelector('#ticket').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var go = t.querySelector('#tk-go');
        go.disabled = true;
        var order = { symbol: symbol, side: side, riskPct: t.querySelector('#tk-risk').value, qty: t.querySelector('#tk-qty').value, sl: t.querySelector('#tk-sl').value, tp: t.querySelector('#tk-tp').value, source: 'manual' };
        App.api.placeOrder(order).then(function (tr) {
          U.toast('Opened ' + (tr.side === 'BUY' ? 'long ' : 'short ') + U.qty(tr.qty) + ' ' + tr.symbol + ' at ' + U.price(tr.entry, tr.symbol), 'ok');
          return App.api.account().then(function (a) { balance = a.balance; updateEstimate(); });
        }).catch(function (e) { U.toast(e.message, 'error'); }).then(function () { go.disabled = false; });
      });
      ticketReady = true;
      setSide(side);
    }
    function updateEstimate() {
      var t = root.querySelector('#ch-ticket'), est = t && t.querySelector('#tk-est');
      if (!ticketReady || !est || !analysis) return;
      var px = analysis.lastPrice, sl = Number(t.querySelector('#tk-sl').value), tp = Number(t.querySelector('#tk-tp').value);
      var q = Number(t.querySelector('#tk-qty').value);
      var err = mpValidateOrder(side, px, sl || null, tp || null);
      if (err) { est.innerHTML = '<span class="error">' + esc(err) + '</span>'; return; }
      if (!(q > 0) && balance !== null && sl) q = mpPositionSize(balance, Number(t.querySelector('#tk-risk').value), px, sl, inst);
      if (!(q > 0)) { est.textContent = balance === null ? '' : 'Risk budget is below one lot at this stop.'; return; }
      var risk = sl ? Math.abs(mpPnl({ side: side, entry: px, qty: q }, sl, inst)) : null;
      var reward = tp ? Math.abs(mpPnl({ side: side, entry: px, qty: q }, tp, inst)) : null;
      est.innerHTML = 'Size <b>' + U.qty(q) + '</b> · risk <b class="down">' + U.money(risk) + '</b>' + (reward !== null ? ' · reward <b class="up">' + U.money(reward) + '</b>' : '') + (risk && reward ? ' · ' + (reward / risk).toFixed(2) + 'R' : '');
    }

    return function () {
      if (klineOff) klineOff();
      if (main) main.remove();
      if (rsiC) rsiC.remove();
    };
  }

  /* ================= Paper account ================= */
  function trades(root) {
    root.innerHTML = '<section class="page-head"><h1>Paper account</h1><p class="muted">' + (App.api.mode === 'remote' ? 'Stored in the Trades sheet. Stops and targets are checked every 5 minutes by the backend.' : 'Stored in this browser. Stops and targets are checked against 15-minute bars on every refresh.') + '</p></section>' +
      '<div id="acct">' + loading() + '</div>' +
      '<section class="panel flush"><header class="pad-h"><h2>Open positions</h2></header><div id="open">' + loading() + '</div></section>' +
      '<section class="panel flush"><header class="pad-h"><h2>Closed trades</h2></header><div id="hist">' + loading() + '</div></section>';
    var painted = false;
    function paintAccount(a) {
      root.querySelector('#acct').innerHTML = accountStrip(a);
      root.querySelector('#open').innerHTML = positionsTable(a.positions, true);
      bindClose(root.querySelector('#open'), function () { App.refreshNow(); });
      App.bindLive(root);
    }
    function paintHistory(list) {
      var closed = list.filter(function (t) { return t.status === 'CLOSED'; });
      root.querySelector('#hist').innerHTML = closed.length ? '<div class="table-wrap"><table><thead><tr><th>Closed</th><th>Instrument</th><th>Side</th><th class="r">Qty</th><th class="r">Entry</th><th class="r">Exit</th><th>Reason</th><th>Source</th><th class="r">P&amp;L</th></tr></thead><tbody>' +
        closed.map(function (t) {
          return '<tr><td>' + U.when(t.closeTime) + '</td><td><b>' + esc(t.symbol) + '</b></td><td>' + U.dir(t.side) + '</td><td class="r">' + U.qty(t.qty) + '</td><td class="r">' + U.price(t.entry, t.symbol) + '</td><td class="r">' + U.price(t.exitPrice, t.symbol) + '</td><td>' + esc(t.exitReason) + '</td><td>' + esc(t.source || 'manual') + '</td><td class="r ' + U.tone(t.pnl) + '">' + U.money(Number(t.pnl), true) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="muted pad">No closed trades yet.</p>';
    }
    function load() {
      var first = !painted;
      return Promise.all([
        App.api.account(first ? paintAccount : null),
        App.api.trades(first ? paintHistory : null)
      ]).then(function (r) {
        painted = true;
        paintAccount(r[0]);
        paintHistory(r[1]);
        App.markUpdated();
      }).catch(function (e) {
        if (!painted) root.querySelector('#acct').innerHTML = errorBox(e);
        throw e;
      });
    }
    load().catch(function () {});
    App.every(load);
  }

  /* ================= Backtest ================= */
  function backtest(root) {
    var sym = App.lastSymbol || (App.api.mode === 'demo' ? 'BTCUSD' : 'EURUSD');
    var opts = MP_INSTRUMENTS.map(function (i) {
      var off = App.api.mode === 'demo' && !i.binance;
      return '<option value="' + i.symbol + '"' + (i.symbol === sym ? ' selected' : '') + (off ? ' disabled' : '') + '>' + i.symbol + ' — ' + U.marketLabel(i.market) + '</option>';
    }).join('');
    root.innerHTML = '<section class="page-head"><h1>Backtest</h1><p class="muted">Replays the Confluence strategy bar by bar on up to 1,000 recent candles. Entries fill at the next bar’s open; if a bar touches both stop and target, the stop is counted.</p></section>' +
      '<form class="panel bt-form" id="bt">' +
      '<label>Instrument<select id="bt-sym">' + opts + '</select></label>' +
      '<label>Timeframe<select id="bt-tf">' + Object.keys(MP_TIMEFRAMES).map(function (t) { return '<option' + (t === App.tf ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></label>' +
      '<label>Score threshold<input id="bt-th" type="number" min="10" max="95" value="' + App.threshold + '"></label>' +
      '<label>Stop (× ATR)<input id="bt-sl" type="number" min="0.5" max="5" step="0.1" value="1.5"></label>' +
      '<label>Reward : risk<input id="bt-rr" type="number" min="0.5" max="6" step="0.1" value="2"></label>' +
      '<label>Risk per trade %<input id="bt-risk" type="number" min="0.1" max="10" step="0.1" value="1"></label>' +
      '<label>Cost per side %<input id="bt-cost" type="number" min="0" max="1" step="0.01" value="0.02"></label>' +
      '<button class="btn primary" type="submit">Run backtest</button></form>' +
      '<div id="bt-out"></div>';
    var chart;
    root.querySelector('#bt').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var out = root.querySelector('#bt-out');
      var s = root.querySelector('#bt-sym').value, tf = root.querySelector('#bt-tf').value;
      App.lastSymbol = s;
      out.innerHTML = loading('Loading candles and replaying…');
      App.api.candles(s, tf, 1000).then(function (d) {
        var candles = mpClosedCandles(d.candles, tf);
        var r = mpBacktest(candles, {
          threshold: root.querySelector('#bt-th').value, slAtr: root.querySelector('#bt-sl').value, rr: root.querySelector('#bt-rr').value,
          riskPct: root.querySelector('#bt-risk').value, costPct: root.querySelector('#bt-cost').value
        });
        var st = r.stats;
        var span = candles.length ? U.when(candles[0].t) + ' – ' + U.when(candles[candles.length - 1].t) : '';
        out.innerHTML = '<dl class="strip">' +
          '<div><dt>Net result</dt><dd class="' + U.tone(st.netProfit) + '">' + U.money(st.netProfit, true) + ' <small>' + U.num(st.returnPct) + '%</small></dd></div>' +
          '<div><dt>Trades</dt><dd>' + st.tradeCount + '</dd></div>' +
          '<div><dt>Win rate</dt><dd>' + U.num(st.winRate, 0) + '%</dd></div>' +
          '<div><dt>Profit factor</dt><dd>' + (isFinite(st.profitFactor) ? U.num(st.profitFactor, 2) : '∞') + '</dd></div>' +
          '<div><dt>Average trade</dt><dd class="' + U.tone(st.avgR) + '">' + U.num(st.avgR, 2) + 'R</dd></div>' +
          '<div><dt>Max drawdown</dt><dd class="down">' + U.num(st.maxDrawdownPct) + '%</dd></div></dl>' +
          '<p class="muted small">' + esc(s) + ' ' + esc(tf) + ' · ' + st.bars + ' bars · ' + span + ' · data: ' + esc(d.source) + '</p>' +
          '<section class="panel flush"><div id="bt-eq" class="chart-sm"></div></section>' +
          '<section class="panel flush"><header class="pad-h"><h2>Trades</h2></header>' + (r.trades.length ? '<div class="table-wrap"><table><thead><tr><th>Entry</th><th>Side</th><th class="r">Entry price</th><th class="r">Exit price</th><th>Exit</th><th class="r">R</th><th class="r">P&amp;L</th></tr></thead><tbody>' +
            r.trades.slice().reverse().map(function (t) {
              return '<tr><td>' + U.when(t.entryTime) + '</td><td>' + U.dir(t.side) + '</td><td class="r">' + U.price(t.entry, s) + '</td><td class="r">' + U.price(t.exit, s) + '</td><td>' + esc(t.reason) + '</td><td class="r ' + U.tone(t.r) + '">' + U.num(t.r, 2) + '</td><td class="r ' + U.tone(t.pnl) + '">' + U.money(t.pnl, true) + '</td></tr>';
            }).join('') + '</tbody></table></div>' : '<p class="muted pad">No trades — try a lower threshold or a longer timeframe.</p>') + '</section>';
        if (chart) chart.remove();
        chart = LightweightCharts.createChart(root.querySelector('#bt-eq'), U.chartTheme());
        var line = chart.addAreaSeries({ lineColor: U.COLORS.accent, topColor: 'rgba(42,75,215,.16)', bottomColor: 'rgba(42,75,215,0)', lineWidth: 2, priceFormat: { type: 'price', precision: 0, minMove: 1 } });
        line.setData(r.curve.map(function (p) { return { time: Math.floor(p.t / 1000), value: p.equity }; }));
        chart.timeScale().fitContent();
      }).catch(function (e) { out.innerHTML = errorBox(e); });
    });
    return function () { if (chart) chart.remove(); };
  }

  /* ================= Settings ================= */
  function settings(root) {
    var conn = MPApi.connection();
    var remote = App.api.mode === 'remote';
    var sec = MPApi.refreshSeconds();
    var liveState = { live: 'streaming', ready: 'on', connecting: 'connecting', blocked: 'Binance is not reachable from here, so the backend is used', off: 'off' };
    root.innerHTML = '<section class="page-head"><h1>Settings</h1></section>' +
      '<section class="panel"><header><h2>Refresh and live prices</h2><span class="muted">saved in this browser</span></header>' +
      '<div class="grid-form">' +
      '<label>Refresh pages automatically<select id="rf-sec">' + [[0, 'Off'], [10, 'Every 10 seconds'], [30, 'Every 30 seconds'], [60, 'Every 60 seconds']].map(function (o) {
        return '<option value="' + o[0] + '"' + (o[0] === sec ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></label>' +
      '<label class="check"><input type="checkbox" id="rf-live"' + (MPApi.liveCrypto() ? ' checked' : '') + '> Live crypto prices from Binance <small id="rf-live-state">(' + esc(liveState[Live.status()]) + ')</small></label>' +
      '</div><p class="muted small">Refreshing pauses while this tab is hidden. With the backend connected, a 10-second refresh suits one person; choose 30 or 60 seconds if several people share the same backend.</p></section>' +
      '<section class="panel"><header><h2>Backend connection</h2><span class="muted">' + (remote ? 'Connected' : 'Demo mode') + '</span></header>' +
      '<p class="muted">Deploy <code>backend/</code> as an Apps Script web app (see the README), then paste its URL and the API token that <code>setup</code> printed. Both are stored only in this browser.</p>' +
      '<form id="conn-form" class="stack">' +
      '<label>Web-app URL<input id="c-url" type="url" placeholder="https://script.google.com/macros/s/…/exec" value="' + esc(conn.url) + '"></label>' +
      '<label>API token<input id="c-token" type="password" autocomplete="off" value="' + esc(conn.token) + '"></label>' +
      '<div class="row"><button class="btn primary" type="submit">Save and connect</button><button class="btn ghost" type="button" id="c-demo">Use demo mode</button></div></form></section>' +
      '<div id="srv">' + loading() + '</div>';

    root.querySelector('#rf-sec').addEventListener('change', function () {
      MPApi.LS.set('refreshSec', Number(this.value));
      U.toast(Number(this.value) ? 'Pages now refresh every ' + this.value + ' seconds.' : 'Automatic refresh is off.', 'ok');
    });
    root.querySelector('#rf-live').addEventListener('change', function () {
      MPApi.LS.set('liveCrypto', this.checked);
      Live.reset();
      U.toast(this.checked ? 'Live crypto prices are on.' : 'Live crypto prices are off.', 'ok');
    });
    Live.onStatus(function (st) {
      var el = document.getElementById('rf-live-state');
      if (el) el.textContent = '(' + liveState[st] + ')';
    });
    root.querySelector('#conn-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var url = root.querySelector('#c-url').value.trim(), token = root.querySelector('#c-token').value.trim();
      if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { U.toast('The URL should start with https://script.google.com/macros/s/', 'error'); return; }
      var test = new MPApi.RemoteApi(url, token);
      test.account().then(function () {
        MPApi.saveConnection(url, token);
        App.reconnect();
        U.toast('Connected to your backend.', 'ok');
      }).catch(function (e) { U.toast('Could not connect: ' + e.message, 'error'); });
    });
    root.querySelector('#c-demo').addEventListener('click', function () {
      MPApi.saveConnection('', '');
      App.reconnect();
      U.toast('Switched to demo mode.');
    });

    App.api.settings().then(function (d) {
      var s = d.settings;
      var html = '<form class="panel" id="set-form"><header><h2>Strategy and risk</h2></header><div class="grid-form">' +
        field('riskPct', 'Risk per trade (% of balance)', s.riskPct, 'number', 'step="0.1" min="0.1" max="10"') +
        field('signalThreshold', 'Signal threshold (score 0–100)', s.signalThreshold, 'number', 'min="10" max="95"') +
        field('slAtr', 'Stop distance (× ATR)', s.slAtr, 'number', 'step="0.1" min="0.5" max="5"') +
        field('rewardRisk', 'Target (× stop distance)', s.rewardRisk, 'number', 'step="0.1" min="0.5" max="6"') +
        (remote ?
          '<label>Scanner timeframe<select name="scanTimeframe">' + Object.keys(MP_TIMEFRAMES).map(function (t) { return '<option' + (t === s.scanTimeframe ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></label>' +
          '<label class="check"><input type="checkbox" name="autoTrade"' + (s.autoTrade ? ' checked' : '') + '> Auto-trade fresh signals on the paper account</label>' +
          field('autoTradeMinScore', 'Auto-trade only when |score| ≥', s.autoTradeMinScore, 'number', 'min="10" max="100"') +
          field('maxOpenPositions', 'Maximum open positions', s.maxOpenPositions, 'number', 'min="1" max="50"') +
          field('alertEmail', 'Email alerts to', s.alertEmail, 'email', 'placeholder="leave blank for none"') : '') +
        '</div>' +
        (remote ? '<h3>Keys</h3><p class="muted small">Saved in Script Properties and never sent back to the browser. Leave a field empty to keep the current value.</p><div class="grid-form">' +
          secretField('TWELVE_DATA_KEY', 'Twelve Data API key (optional fallback)', d.secrets) +
          secretField('TELEGRAM_BOT_TOKEN', 'Telegram bot token', d.secrets) +
          secretField('TELEGRAM_CHAT_ID', 'Telegram chat ID', d.secrets) + '</div>' : '') +
        '<div class="row"><button class="btn primary" type="submit">Save settings</button></div></form>';

      if (remote) {
        var on = {};
        d.watchlist.forEach(function (w) { on[w.symbol] = w.enabled === true || String(w.enabled).toLowerCase() === 'true'; });
        html += '<form class="panel" id="wl-form"><header><h2>Scanner watchlist</h2><span class="muted">instruments the scheduled scanner logs and alerts on</span></header><div class="wl">' +
          MP_MARKETS.map(function (m) {
            return '<fieldset><legend>' + U.marketLabel(m) + '</legend>' + MP_INSTRUMENTS.filter(function (i) { return i.market === m; }).map(function (i) {
              return '<label class="check"><input type="checkbox" value="' + i.symbol + '"' + (on[i.symbol] ? ' checked' : '') + '> ' + i.symbol + '</label>';
            }).join('') + '</fieldset>';
          }).join('') + '</div><div class="row"><button class="btn primary" type="submit">Save watchlist</button><button class="btn ghost" type="button" id="scan-now">Run scanner now</button></div></form>';
      }
      html += '<section class="panel danger"><header><h2>Reset paper account</h2></header><p class="muted">Deletes every paper trade' + (remote ? ' and equity snapshot' : '') + ' and starts again from the balance below.</p>' +
        '<form id="reset-form" class="row"><label>Starting balance (USD)<input id="r-bal" type="number" min="100" step="100" value="' + esc(s.initialBalance) + '"></label><button class="btn sell" type="submit">Reset account</button></form></section>';
      root.querySelector('#srv').innerHTML = html;

      root.querySelector('#set-form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var f = ev.target, patch = {}, secrets = {};
        f.querySelectorAll('[name]').forEach(function (i) {
          if (i.dataset.secret) { if (i.value.trim()) secrets[i.name] = i.value.trim(); return; }
          patch[i.name] = i.type === 'checkbox' ? i.checked : i.value;
        });
        App.api.saveSettings(patch, secrets).then(function () {
          App.invalidate(true);
          U.toast('Settings saved.', 'ok');
          App.route();
        }).catch(function (e) { U.toast(e.message, 'error'); });
      });
      var wl = root.querySelector('#wl-form');
      if (wl) {
        wl.addEventListener('submit', function (ev) {
          ev.preventDefault();
          var syms = Array.prototype.map.call(wl.querySelectorAll('input:checked'), function (i) { return i.value; });
          App.api.saveWatchlist(syms).then(function () { U.toast('Watchlist saved: ' + syms.length + ' instruments.', 'ok'); }).catch(function (e) { U.toast(e.message, 'error'); });
        });
        root.querySelector('#scan-now').addEventListener('click', function () {
          var b = this; b.disabled = true; b.textContent = 'Scanning…';
          App.api.runScanner().then(function (r) { U.toast(r.fresh.length ? r.fresh.length + ' new signal(s) logged.' : 'Scan finished. No new signals.', 'ok'); })
            .catch(function (e) { U.toast(e.message, 'error'); }).then(function () { b.disabled = false; b.textContent = 'Run scanner now'; });
        });
      }
      root.querySelector('#reset-form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (!confirm('Delete all paper trades and reset the balance?')) return;
        App.api.resetAccount(root.querySelector('#r-bal').value).then(function () { App.invalidate(); U.toast('Paper account reset.', 'ok'); })
          .catch(function (e) { U.toast(e.message, 'error'); });
      });
    }).catch(function (e) { root.querySelector('#srv').innerHTML = errorBox(e); });

    function field(name, label, value, type, attrs) {
      return '<label>' + label + '<input name="' + name + '" type="' + type + '" value="' + esc(value) + '" ' + (attrs || '') + '></label>';
    }
    function secretField(name, label, status) {
      return '<label>' + label + ' <small class="' + (status[name] ? 'up' : 'muted') + '">' + (status[name] ? 'set' : 'not set') + '</small><input name="' + name + '" data-secret="1" type="password" autocomplete="off"></label>';
    }
  }

  window.Views = { overview: overview, scanner: scanner, chart: chartView, trades: trades, backtest: backtest, settings: settings };
})();
