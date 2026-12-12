// GENERATED from shared/backtest.js by scripts/sync-shared.mjs — edit the shared file, not this copy.
/* MarketPilot AI — bar-by-bar backtester for the Confluence strategy (shared).
 *
 * Rules (no look-ahead):
 *   - The signal is evaluated on the close of bar i; a fresh signal (see mpFreshSignal)
 *     enters at the OPEN of bar i+1. SL/TP keep their ATR distance from the actual fill.
 *   - While in a trade, each bar checks SL then TP (stop first when both are touched).
 *   - An opposite fresh signal closes the trade at that bar's close (and may reverse next bar).
 *   - Risk per trade is a % of current equity (compounding). Costs: `costPct` per side.
 */
function mpBacktest(candles, opts) {
  opts = opts || {};
  var initial = Number(opts.initialEquity || 10000);
  var riskPct = Number(opts.riskPct || 1);
  var costPct = Number(opts.costPct || 0);
  var ind = mpComputeIndicators(candles, opts);
  var start = mpMinBars(opts);

  var equity = initial, peak = initial, maxDd = 0;
  var trades = [], curve = [];
  var pos = null, sigState = {}, pending = null;

  function closeTrade(price, time, reason) {
    var d = pos.side === 'BUY' ? 1 : -1;
    var move = (price - pos.entry) * d;
    var r = move / pos.risk;
    var cost = pos.riskAmount / pos.risk * pos.entry * costPct / 100 * 2;
    var pnl = r * pos.riskAmount - cost;
    equity += pnl;
    trades.push({ side: pos.side, entryTime: pos.time, entry: pos.entry, exitTime: time, exit: price, r: r, pnl: pnl, reason: reason, score: pos.score });
    pos = null;
  }

  for (var i = start; i < candles.length; i++) {
    var c = candles[i];

    // 1) fill a pending entry at this bar's open
    if (pending && !pos) {
      var entry = c.o;
      var dist = pending.slDist;
      var d0 = pending.side === 'BUY' ? 1 : -1;
      pos = {
        side: pending.side, entry: entry, time: c.t, score: pending.score,
        sl: entry - d0 * dist, tp: entry + d0 * dist * ind.opts.rr,
        risk: dist, riskAmount: equity * riskPct / 100
      };
    }
    pending = null;

    // 2) manage the open trade intrabar
    if (pos) {
      var d = pos.side === 'BUY' ? 1 : -1;
      var hitSl = d === 1 ? c.l <= pos.sl : c.h >= pos.sl;
      var hitTp = d === 1 ? c.h >= pos.tp : c.l <= pos.tp;
      if (hitSl) closeTrade(pos.sl, c.t, 'SL');
      else if (hitTp) closeTrade(pos.tp, c.t, 'TP');
    }

    // 3) evaluate the signal on this bar's close
    var s = mpScoreAt(candles, ind, i);
    var dir = s ? s.direction : 'NEUTRAL';
    var fresh = mpFreshSignal(sigState, dir);
    if (fresh) {
      if (pos && pos.side !== dir) closeTrade(c.c, c.t, 'Reverse');
      if (!pos && i < candles.length - 1) pending = { side: dir, slDist: ind.opts.slAtr * s.atr, score: s.score };
    }

    // 4) mark to market
    var mtm = equity;
    if (pos) mtm += (c.c - pos.entry) * (pos.side === 'BUY' ? 1 : -1) / pos.risk * pos.riskAmount;
    peak = Math.max(peak, mtm);
    maxDd = Math.max(maxDd, peak ? (peak - mtm) / peak * 100 : 0);
    curve.push({ t: c.t, equity: mtm });
  }
  if (pos) closeTrade(candles[candles.length - 1].c, candles[candles.length - 1].t, 'End');

  var wins = trades.filter(function (t) { return t.pnl > 0; });
  var losses = trades.filter(function (t) { return t.pnl <= 0; });
  var gw = wins.reduce(function (a, t) { return a + t.pnl; }, 0);
  var gl = -losses.reduce(function (a, t) { return a + t.pnl; }, 0);
  var totalR = trades.reduce(function (a, t) { return a + t.r; }, 0);
  return {
    trades: trades,
    curve: curve,
    stats: {
      initialEquity: initial,
      finalEquity: equity,
      netProfit: equity - initial,
      returnPct: (equity - initial) / initial * 100,
      tradeCount: trades.length,
      winRate: trades.length ? wins.length / trades.length * 100 : 0,
      profitFactor: gl ? gw / gl : (gw ? Infinity : 0),
      avgR: trades.length ? totalR / trades.length : 0,
      totalR: totalR,
      maxDrawdownPct: maxDd,
      bars: candles.length
    }
  };
}
