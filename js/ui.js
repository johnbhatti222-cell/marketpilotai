/* MarketPilot AI — small UI helpers. */
(function () {
  var MARKET_LABEL = { forex: 'Forex', crypto: 'Crypto', stocks: 'US stocks', gold: 'Gold' };

  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function digitsFor(symbol) { var i = mpInstrument(symbol); return i ? i.digits : 2; }

  function price(v, symbolOrDigits) {
    if (v === null || v === undefined || v === '' || !isFinite(v)) return '—';
    var d = typeof symbolOrDigits === 'number' ? symbolOrDigits : digitsFor(symbolOrDigits);
    return Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function money(v, signed) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    var s = Math.abs(v).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
    if (!signed) return v < 0 ? '−' + s : s;
    return (v > 0 ? '+' : v < 0 ? '−' : '') + s;
  }

  function num(v, d) { return v === null || v === undefined || !isFinite(v) ? '—' : Number(v).toFixed(d === undefined ? 1 : d); }

  function qty(v) {
    return Number(v).toLocaleString('en-US', { maximumFractionDigits: 6 });
  }

  function tone(v) { return v > 0 ? 'up' : v < 0 ? 'down' : ''; }

  function when(t) {
    if (!t) return '—';
    var d = new Date(isNaN(Number(t)) ? t : Number(t));
    return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  /** The confluence meter: a -100…+100 bar with the signal threshold marked. */
  function meter(score, threshold) {
    score = Number(score) || 0;
    threshold = threshold || 45;
    var w = Math.min(Math.abs(score), 100) / 2;
    var side = score >= 0 ? 'left:50%' : 'right:50%';
    var cls = score >= threshold ? 'buy' : score <= -threshold ? 'sell' : score > 0 ? 'lean-buy' : 'lean-sell';
    return '<span class="meter" role="img" aria-label="Signal score ' + score + ' of 100">' +
      '<span class="meter-fill ' + cls + '" style="' + side + ';width:' + w + '%"></span>' +
      '<span class="meter-tick" style="left:' + (50 - threshold / 2) + '%"></span>' +
      '<span class="meter-tick" style="left:' + (50 + threshold / 2) + '%"></span>' +
      '</span><span class="meter-num ' + tone(score) + '">' + (score > 0 ? '+' : '') + score + '</span>';
  }

  function dir(d) {
    var label = d === 'BUY' ? 'Buy' : d === 'SELL' ? 'Sell' : 'Wait';
    return '<span class="dir dir-' + String(d || 'NEUTRAL').toLowerCase() + '">' + label + '</span>';
  }

  function marketLabel(m) { return MARKET_LABEL[m] || m; }

  var toastTimer;
  function toast(msg, kind) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.className = 'toast show ' + (kind || '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast'; }, kind === 'error' ? 7000 : 3500);
  }

  function chartTheme(extra) {
    return Object.assign({
      autoSize: true,
      layout: { background: { color: '#ffffff' }, textColor: '#56657a', fontFamily: 'Instrument Sans, system-ui, sans-serif', fontSize: 12 },
      grid: { vertLines: { color: '#eef1f5' }, horzLines: { color: '#eef1f5' } },
      rightPriceScale: { borderColor: '#d6dce4' },
      timeScale: { borderColor: '#d6dce4', timeVisible: true, secondsVisible: false },
      crosshair: { mode: 0 }
    }, extra || {});
  }

  /** Brief tint on a value that just changed, so a ticking price is easy to follow. */
  function flash(el, up) {
    el.classList.remove('tick-up', 'tick-down');
    void el.offsetWidth; // restart the animation
    el.classList.add(up ? 'tick-up' : 'tick-down');
  }

  var COLORS = { up: '#0e7c66', down: '#c42b3c', accent: '#2a4bd7', ink: '#142033', muted: '#8492a6', ema1: '#2a4bd7', ema2: '#d99a1e', ema3: '#7a5bc7' };

  window.UI = { esc: esc, price: price, money: money, num: num, qty: qty, tone: tone, when: when, meter: meter, dir: dir, marketLabel: marketLabel, toast: toast, flash: flash, chartTheme: chartTheme, COLORS: COLORS };
})();
