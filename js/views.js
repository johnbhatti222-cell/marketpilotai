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

  function positionsTable(list, withClose) {
    if (!list.length) return '<p class="muted pad">No open positions. Open one from <a href="#/chart">Chart &amp; trade</a>.</p>';
    return '<div class="table-wrap"><table><thead><tr><th>Instrument</th><th>Side</th><th class="r">Qty</th><th class="r">Entry</th><th class="r">Mark</th><th class="r">Stop</th><th class="r">Target</th><th class="r">P&amp;L</th>' + (withClose ? '<th></th>' : '') + '</tr></thead><tbody>' +
      list.map(function (p) {
        return '<tr><td><a href="#/chart/' + esc(p.symbol) + '"><b>' + esc(p.symbol) + '</b></a></td><td>' + U.dir(p.side) + '</td>' +
          '<td class="r">' + U.qty(p.qty) + '</td><td class="r">' + U.price(p.entry, p.symbol) + '</td><td class="r">' + U.price(p.mark, p.symbol) + '</td>' +
          '<td class="r">' + U.price(p.sl, p.symbol) + '</td><td class="r">' + U.price(p.tp, p.symbol) + '</td>' +
          '<td class="r ' + U.tone(p.upnl) + '">' + U.money(p.upnl, true) + '</td>' +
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
        return '<tr><td>' + name + '</td><td class="r">' + U.price(r.lastPrice, r.symbol) + '</td><td class="meter-col">' + U.meter(r.score, threshold) + '</td><td>' + U.dir(r.direction) + '</td>' +
          '<td class="r">' + U.num(r.rsi) + '</td><td class="r">' + U.num(r.adx) + '</td><td class="r">' + U.price(r.sl, r.symbol) + '</td><td class="r">' + U.price(r.tp, r.symbol) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  /* ================= Overview ================= */
  function overview(root) {
    var remote = App.api.mode === 'remote';
    root.innerHTML =
      '<section class="page-head"><h1>Market overview</h1><p class="muted">' +
      (remote ? 'Live from your Apps Script backend. Scores refresh on each visit; the scheduled scanner logs new signals to your sheet.'
        : 'Demo mode: crypto data straight from Binance and a paper account stored in this browser. <a href="#/settings">Connect your backend</a> for forex, gold and stocks.') +
      '</p></section>' +
      '<div id="acct">' + loading('Loading account…') + '</div>' +
      '<div class="grid2">' +
      '<section class="panel"><header><h2>Strongest setups</h2>' + tfControl(App.tf, 'ov-tf') + '</header><div id="setups">' + loading('Scoring instruments…') + '</div></section>' +
      '<section class="panel"><header><h2>Open positions</h2><a href="#/trades">Paper account</a></header><div id="positions">' + loading() + '</div></section>' +
      '</div>' +
      (remote ? '<section class="panel"><header><h2>Equity history</h2><span class="muted">hourly snapshots</span></header><div id="eq" class="chart-sm"></div></section>' +
        '<section class="panel"><header><h2>Signal log</h2><span class="muted">fresh signals from the scheduled scanner</span></header><div id="siglog">' + loading() + '</div></section>' : '');

    var chart;
    function loadAccount() {
      return App.api.account().then(function (a) {
        root.querySelector('#acct').innerHTML = accountStrip(a);
        root.querySelector('#positions').innerHTML = positionsTable(a.positions, false);
      }).catch(function (e) { root.querySelector('#acct').innerHTML = errorBox(e); root.querySelector('#positions').innerHTML = ''; });
    }
    function loadSetups() {
      var box = root.querySelector('#setups');
      box.innerHTML = loading('Scoring instruments…');
      App.scan(App.tf).then(function (rows) {
        var ranked = rows.filter(function (r) { return !r.error && !r.unavailable && !r.insufficient; })
          .sort(function (a, b) { return Math.abs(b.score) - Math.abs(a.score); }).slice(0, 6);
        box.innerHTML = ranked.length ? '<ul class="setups">' + ranked.map(function (r) {
          return '<li><a href="#/chart/' + esc(r.symbol) + '"><b>' + esc(r.symbol) + '</b><small>' + U.marketLabel(r.market) + '</small></a>' +
            '<span class="meter-cell">' + U.meter(r.score, App.threshold) + '</span>' + U.dir(r.direction) + '</li>';
        }).join('') + '</ul>' : '<p class="muted pad">No instruments could be scored. Check Settings.</p>';
      }).catch(function (e) { box.innerHTML = errorBox(e); });
    }
    root.querySelector('#ov-tf').addEventListener('click', function (ev) {
      var tf = ev.target.dataset.tf; if (!tf) return;
      App.tf = tf;
      this.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.tf === tf); });
      loadSetups();
    });
    loadAccount();
    loadSetups();

    if (remote) {
      App.api.equity().then(function (pts) {
        var el = root.querySelector('#eq');
        if (!el) return;
        if (pts.length < 2) { el.outerHTML = '<p class="muted pad">The equity curve appears after the hourly monitor has run twice.</p>'; return; }
        chart = LightweightCharts.createChart(el, U.chartTheme());
        var s = chart.addAreaSeries({ lineColor: U.COLORS.accent, topColor: 'rgba(42,75,215,.18)', bottomColor: 'rgba(42,75,215,0)', lineWidth: 2 });
        s.setData(pts.map(function (p) { return { time: Math.floor(Date.parse(p.time) / 1000), value: Number(p.equity) }; }));
        chart.timeScale().fitContent();
      }).catch(function () {});
      App.api.signals(25).then(function (sigs) {
        var box = root.querySelector('#siglog');
        if (!box) return;
        box.innerHTML = sigs.length ? '<div class="table-wrap"><table><thead><tr><th>Time</th><th>Instrument</th><th>Signal</th><th class="r">Score</th><th class="r">Price</th><th class="r">Stop</th><th class="r">Target</th><th>Paper trade</th></tr></thead><tbody>' +
          sigs.map(function (s) {
            return '<tr><td>' + U.when(s.time) + '</td><td><a href="#/chart/' + esc(s.symbol) + '"><b>' + esc(s.symbol) + '</b></a> <small>' + esc(s.timeframe) + '</small></td><td>' + U.dir(s.direction) + '</td>' +
              '<td class="r ' + U.tone(s.score) + '">' + esc(s.score) + '</td><td class="r">' + U.price(s.price, s.symbol) + '</td><td class="r">' + U.price(s.sl, s.symbol) + '</td><td class="r">' + U.price(s.tp, s.symbol) + '</td><td>' + (s.tradeId ? 'Opened' : '—') + '</td></tr>';
          }).join('') + '</tbody></table></div>'
          : '<p class="muted pad">No signals logged yet. The scanner runs every time a bar closes on your scan timeframe.</p>';
      }).catch(function (e) { var b = root.querySelector('#siglog'); if (b) b.innerHTML = errorBox(e); });
    }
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
      '<button class="btn ghost" id="sc-refresh" type="button">Refresh</button></div>' +
      '<section class="panel flush"><div id="sc-body">' + loading('Scoring instruments…') + '</div></section>';

    var rows = [];
    function render() {
      var list = rows.filter(function (r) { return market === 'all' || r.market === market; })
        .sort(function (a, b) { return Math.abs(b.score || 0) - Math.abs(a.score || 0); });
      root.querySelector('#sc-body').innerHTML = scanTable(list, App.threshold);
    }
    function load(force) {
      root.querySelector('#sc-body').innerHTML = loading('Scoring instruments…');
      App.scan(App.tf, force).then(function (r) { rows = r; render(); })
        .catch(function (e) { root.querySelector('#sc-body').innerHTML = errorBox(e); });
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
      this.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.tf === tf); });
      load();
    });
    root.querySelector('#sc-refresh').addEventListener('click', function () { load(true); });
    load();
  }

  /* ================= Chart & trade ================= */
  function chartView(root, params) {
    var symbol = (params[0] || App.lastSymbol || (App.api.mode === 'demo' ? 'BTCUSD' : 'EURUSD')).toUpperCase();
    if (!mpInstrument(symbol)) symbol = 'BTCUSD';
    App.lastSymbol = symbol;
    var inst = mpInstrument(symbol);
    var options = MP_MARKETS.map(function (m) {
      return '<optgroup label="' + U.marketLabel(m) + '">' + MP_INSTRUMENTS.filter(function (i) { return i.market === m; }).map(function (i) {
        var off = App.api.mode === 'demo' && !i.binance;
        return '<option value="' + i.symbol + '"' + (i.symbol === symbol ? ' selected' : '') + (off ? ' disabled' : '') + '>' + i.symbol + ' — ' + esc(i.name) + (off ? ' (backend)' : '') + '</option>';
      }).join('') + '</optgroup>';
    }).join('');

    root.innerHTML =
      '<div class="chart-head"><div><label class="sr" for="ch-sym">Instrument</label><select id="ch-sym" class="sym-select">' + options + '</select>' +
      '<h1 class="sym">' + esc(symbol) + '<span id="ch-price"></span></h1><p class="muted">' + esc(inst.name) + ' · ' + U.marketLabel(inst.market) + ' · <span id="ch-src"></span></p></div>' +
      tfControl(App.tf, 'ch-tf') + '</div>' +
      '<div class="trade-layout">' +
      '<section class="panel flush chart-panel"><div id="ch-main" class="chart-main"></div><div id="ch-rsi" class="chart-rsi"></div>' +
      '<p class="legend"><span class="sw" style="background:' + U.COLORS.ema1 + '"></span>EMA 21 <span class="sw" style="background:' + U.COLORS.ema2 + '"></span>EMA 55 <span class="sw" style="background:' + U.COLORS.ema3 + '"></span>EMA 200 <span class="sw tri-up"></span>fresh buy <span class="sw tri-down"></span>fresh sell</p></section>' +
      '<aside class="side">' +
      '<section class="panel" id="ch-analysis">' + loading('Analysing…') + '</section>' +
      '<section class="panel" id="ch-ticket"></section>' +
      '</aside></div>';

    var charts = [];
    var analysis = null, balance = null;

    root.querySelector('#ch-sym').addEventListener('change', function () { location.hash = '#/chart/' + this.value; });
    root.querySelector('#ch-tf').addEventListener('click', function (ev) {
      var tf = ev.target.dataset.tf; if (!tf) return;
      App.tf = tf;
      App.route();
    });

    Promise.all([App.api.candles(symbol, App.tf, 500), App.api.strategyOpts()]).then(function (r) {
      var data = r[0], opts = r[1];
      var candles = data.candles;
      root.querySelector('#ch-src').textContent = 'data: ' + data.source;
      var last = candles[candles.length - 1];
      root.querySelector('#ch-price').innerHTML = ' ' + U.price(last.c, symbol);
      drawChart(candles, opts);
      var closed = mpClosedCandles(candles, App.tf);
      analysis = mpAnalyze(closed, opts);
      analysis.lastPrice = last.c;
      renderAnalysis();
      renderTicket(opts);
    }).catch(function (e) {
      root.querySelector('#ch-analysis').innerHTML = errorBox(e);
      root.querySelector('#ch-main').innerHTML = '';
    });
    App.api.account().then(function (a) { balance = a.balance; updateEstimate(); }).catch(function () {});

    function drawChart(candles, opts) {
      var main = LightweightCharts.createChart(root.querySelector('#ch-main'), U.chartTheme());
      var rsiC = LightweightCharts.createChart(root.querySelector('#ch-rsi'), U.chartTheme({ timeScale: { visible: false } }));
      charts.push(main, rsiC);
      var cs = main.addCandlestickSeries({ upColor: U.COLORS.up, downColor: U.COLORS.down, wickUpColor: U.COLORS.up, wickDownColor: U.COLORS.down, borderVisible: false,
        priceFormat: { type: 'price', precision: inst.digits, minMove: Math.pow(10, -inst.digits) } });
      var toT = function (t) { return Math.floor(t / 1000); };
      cs.setData(candles.map(function (c) { return { time: toT(c.t), open: c.o, high: c.h, low: c.l, close: c.c }; }));

      var ind = mpComputeIndicators(candles, opts);
      [['emaFast', U.COLORS.ema1], ['emaSlow', U.COLORS.ema2], ['emaTrend', U.COLORS.ema3]].forEach(function (p) {
        var s = main.addLineSeries({ color: p[1], lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
        s.setData(candles.map(function (c, i) { return ind[p[0]][i] === null ? null : { time: toT(c.t), value: ind[p[0]][i] }; }).filter(Boolean));
      });

      // markers for fresh signals on closed bars
      var markers = [], sigState = {};
      var closedLen = mpClosedCandles(candles, App.tf).length;
      for (var i = mpMinBars(opts); i < closedLen; i++) {
        var s = mpScoreAt(candles, ind, i);
        var d = s ? s.direction : 'NEUTRAL';
        if (mpFreshSignal(sigState, d)) {
          markers.push(d === 'BUY'
            ? { time: toT(candles[i].t), position: 'belowBar', color: U.COLORS.up, shape: 'arrowUp', text: 'B' }
            : { time: toT(candles[i].t), position: 'aboveBar', color: U.COLORS.down, shape: 'arrowDown', text: 'S' });
        }
      }
      cs.setMarkers(markers);
      App._priceSeries = cs;

      var rs = rsiC.addLineSeries({ color: U.COLORS.accent, lineWidth: 1, priceLineVisible: false });
      rs.setData(candles.map(function (c, i) { return ind.rsi[i] === null ? null : { time: toT(c.t), value: ind.rsi[i] }; }).filter(Boolean));
      [70, 30].forEach(function (v) { rs.createPriceLine({ price: v, color: '#b8c1ce', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '' }); });

      main.timeScale().subscribeVisibleLogicalRangeChange(function (range) { if (range) rsiC.timeScale().setVisibleLogicalRange(range); });
      main.timeScale().setVisibleLogicalRange({ from: candles.length - 150, to: candles.length + 3 });
    }

    function renderAnalysis() {
      var a = analysis, box = root.querySelector('#ch-analysis');
      if (a.insufficient) { box.innerHTML = '<h2>Signal</h2><p class="muted">' + esc(a.reasons[0]) + '</p>'; return; }
      box.innerHTML = '<header><h2>Signal on last closed ' + esc(App.tf) + ' bar</h2></header>' +
        '<div class="verdict">' + U.dir(a.direction) + '<span class="meter-cell wide">' + U.meter(a.score, App.threshold) + '</span></div>' +
        (a.direction !== 'NEUTRAL' ? '<dl class="levels"><div><dt>Entry</dt><dd>' + U.price(a.entry, symbol) + '</dd></div><div><dt>Stop</dt><dd class="down">' + U.price(a.sl, symbol) + '</dd></div><div><dt>Target</dt><dd class="up">' + U.price(a.tp, symbol) + '</dd></div></dl>' : '<p class="muted">Score is inside the ±' + App.threshold + ' band or against the EMA trend, so there is no trade setup right now.</p>') +
        '<ul class="reasons">' + a.reasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>' +
        '<p class="muted small">RSI ' + U.num(a.rsi) + ' · ADX ' + U.num(a.adx) + ' · ATR ' + U.price(a.atr, symbol) + '</p>';
      if (a.direction !== 'NEUTRAL' && App._priceSeries) {
        App._priceSeries.createPriceLine({ price: a.sl, color: U.COLORS.down, lineWidth: 1, lineStyle: 2, title: 'stop' });
        App._priceSeries.createPriceLine({ price: a.tp, color: U.COLORS.up, lineWidth: 1, lineStyle: 2, title: 'target' });
      }
    }

    var side = 'BUY';
    function levelsFor(s, opts) {
      var a = analysis, px = a.lastPrice, atr = a.atr || px * 0.01;
      var d = s === 'BUY' ? 1 : -1;
      if (a.direction === s) return { sl: a.sl, tp: a.tp };
      var dist = (opts.slAtr || 1.5) * atr;
      return { sl: px - d * dist, tp: px + d * dist * (opts.rr || 2) };
    }
    function renderTicket(opts) {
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
        var lv = levelsFor(s, opts);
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
          App.invalidate();
        }).catch(function (e) { U.toast(e.message, 'error'); }).then(function () { go.disabled = false; });
      });
      setSide(side);
    }
    function updateEstimate() {
      var t = root.querySelector('#ch-ticket'), est = t && t.querySelector('#tk-est');
      if (!est || !analysis) return;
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

    return function () { charts.forEach(function (c) { c.remove(); }); App._priceSeries = null; };
  }

  /* ================= Paper account ================= */
  function trades(root) {
    root.innerHTML = '<section class="page-head"><h1>Paper account</h1><p class="muted">' + (App.api.mode === 'remote' ? 'Stored in the Trades sheet. Stops and targets are checked every 5 minutes by the backend.' : 'Stored in this browser. Stops and targets are checked against 15-minute bars each time you open this page.') + '</p></section>' +
      '<div id="acct">' + loading() + '</div>' +
      '<section class="panel flush"><header class="pad-h"><h2>Open positions</h2></header><div id="open">' + loading() + '</div></section>' +
      '<section class="panel flush"><header class="pad-h"><h2>Closed trades</h2></header><div id="hist">' + loading() + '</div></section>';
    function load() {
      App.api.account().then(function (a) {
        root.querySelector('#acct').innerHTML = accountStrip(a);
        root.querySelector('#open').innerHTML = positionsTable(a.positions, true);
        bindClose(root.querySelector('#open'), load);
        return App.api.trades();
      }).then(function (list) {
        var closed = list.filter(function (t) { return t.status === 'CLOSED'; });
        root.querySelector('#hist').innerHTML = closed.length ? '<div class="table-wrap"><table><thead><tr><th>Closed</th><th>Instrument</th><th>Side</th><th class="r">Qty</th><th class="r">Entry</th><th class="r">Exit</th><th>Reason</th><th>Source</th><th class="r">P&amp;L</th></tr></thead><tbody>' +
          closed.map(function (t) {
            return '<tr><td>' + U.when(t.closeTime) + '</td><td><b>' + esc(t.symbol) + '</b></td><td>' + U.dir(t.side) + '</td><td class="r">' + U.qty(t.qty) + '</td><td class="r">' + U.price(t.entry, t.symbol) + '</td><td class="r">' + U.price(t.exitPrice, t.symbol) + '</td><td>' + esc(t.exitReason) + '</td><td>' + esc(t.source || 'manual') + '</td><td class="r ' + U.tone(t.pnl) + '">' + U.money(Number(t.pnl), true) + '</td></tr>';
          }).join('') + '</tbody></table></div>' : '<p class="muted pad">No closed trades yet.</p>';
      }).catch(function (e) { root.querySelector('#acct').innerHTML = errorBox(e); });
    }
    load();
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
    root.innerHTML = '<section class="page-head"><h1>Settings</h1></section>' +
      '<section class="panel"><header><h2>Backend connection</h2><span class="muted">' + (remote ? 'Connected' : 'Demo mode') + '</span></header>' +
      '<p class="muted">Deploy <code>backend/</code> as an Apps Script web app (see the README), then paste its URL and the API token that <code>setup</code> printed. Both are stored only in this browser.</p>' +
      '<form id="conn-form" class="stack">' +
      '<label>Web-app URL<input id="c-url" type="url" placeholder="https://script.google.com/macros/s/…/exec" value="' + esc(conn.url) + '"></label>' +
      '<label>API token<input id="c-token" type="password" autocomplete="off" value="' + esc(conn.token) + '"></label>' +
      '<div class="row"><button class="btn primary" type="submit">Save and connect</button><button class="btn ghost" type="button" id="c-demo">Use demo mode</button></div></form></section>' +
      '<div id="srv">' + loading() + '</div>';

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
