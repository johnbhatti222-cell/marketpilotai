// GENERATED from shared/strategy.js by scripts/sync-shared.mjs — edit the shared file, not this copy.
/* MarketPilot AI — "Confluence" signal engine (shared).
 *
 * Scores each closed bar from -100 (strong sell) to +100 (strong buy) by combining
 * five independent evidence groups, then gates the result through a trend filter:
 *
 *   Trend structure   ±30  EMA fast vs slow, price vs long-term EMA
 *   Momentum (MACD)   ±20  histogram sign and slope
 *   RSI regime        ±20  >55 bullish / <45 bearish; extremes are faded to 0
 *   Price action      ±15  close vs Bollinger mid, 20-bar breakout
 *   Trend strength    ±15  ADX ≥ 25 adds weight in the trend direction; ADX < 18 damps the score
 *
 * A BUY needs score ≥ threshold AND fast EMA above slow EMA (SELL mirrored).
 * Stops are ATR-based; targets are a fixed reward:risk multiple.
 */
var MP_STRATEGY_DEFAULTS = {
  emaFast: 21,
  emaSlow: 55,
  emaTrend: 200,
  rsiPeriod: 14,
  atrPeriod: 14,
  adxPeriod: 14,
  breakout: 20,
  slAtr: 1.5,
  rr: 2,
  threshold: 45
};

function mpStrategyOptions(opts) {
  var o = {};
  for (var k in MP_STRATEGY_DEFAULTS) o[k] = MP_STRATEGY_DEFAULTS[k];
  if (opts) for (var j in opts) if (opts[j] !== undefined && opts[j] !== null && opts[j] !== '') o[j] = Number(opts[j]);
  return o;
}

/** Computes every indicator once so scoring a bar is O(1). */
function mpComputeIndicators(candles, opts) {
  var o = mpStrategyOptions(opts);
  var closes = candles.map(function (c) { return c.c; });
  return {
    opts: o,
    closes: closes,
    emaFast: mpEma(closes, o.emaFast),
    emaSlow: mpEma(closes, o.emaSlow),
    emaTrend: mpEma(closes, o.emaTrend),
    rsi: mpRsi(closes, o.rsiPeriod),
    macd: mpMacd(closes, 12, 26, 9),
    atr: mpAtr(candles, o.atrPeriod),
    bb: mpBollinger(closes, 20, 2),
    adx: mpAdx(candles, o.adxPeriod),
    don: mpDonchianPrev(candles, o.breakout)
  };
}

function mpMinBars(opts) {
  var o = mpStrategyOptions(opts);
  return Math.max(o.emaSlow, 35, o.adxPeriod * 2 + 1, o.breakout) + 2;
}

/** Scores bar i. Returns null during warm-up. */
function mpScoreAt(candles, ind, i) {
  var o = ind.opts;
  var c = candles[i];
  var ef = ind.emaFast[i], es = ind.emaSlow[i], et = ind.emaTrend[i];
  var rsi = ind.rsi[i], h = ind.macd.hist[i], hp = ind.macd.hist[i - 1];
  var atr = ind.atr[i], adx = ind.adx.adx[i], mid = ind.bb.mid[i];
  if ([ef, es, rsi, h, hp, atr, adx, mid].some(function (v) { return v === null || v === undefined; })) return null;

  var reasons = [];
  var score = 0;

  // Trend structure (±30)
  var emaUp = ef > es;
  score += emaUp ? 15 : -15;
  reasons.push(emaUp ? 'EMA ' + o.emaFast + ' above EMA ' + o.emaSlow : 'EMA ' + o.emaFast + ' below EMA ' + o.emaSlow);
  var trendRef = et !== null ? et : es;
  var aboveTrend = c.c > trendRef;
  score += aboveTrend ? 15 : -15;
  reasons.push((aboveTrend ? 'Price above ' : 'Price below ') + (et !== null ? 'EMA ' + o.emaTrend : 'EMA ' + o.emaSlow));

  // Momentum (±20)
  score += h > 0 ? 10 : -10;
  score += h > hp ? 10 : -10;
  reasons.push('MACD histogram ' + (h > 0 ? 'positive' : 'negative') + ' and ' + (h > hp ? 'rising' : 'falling'));

  // RSI regime (±20), extremes faded
  var rsiPts;
  if (rsi >= 75) { rsiPts = 0; reasons.push('RSI ' + rsi.toFixed(1) + ' overbought — momentum stretched'); }
  else if (rsi <= 25) { rsiPts = 0; reasons.push('RSI ' + rsi.toFixed(1) + ' oversold — momentum stretched'); }
  else if (rsi > 55) { rsiPts = 20; reasons.push('RSI ' + rsi.toFixed(1) + ' in bullish regime'); }
  else if (rsi >= 50) rsiPts = 10;
  else if (rsi >= 45) rsiPts = -10;
  else { rsiPts = -20; reasons.push('RSI ' + rsi.toFixed(1) + ' in bearish regime'); }
  score += rsiPts;

  // Price action (±15)
  score += c.c > mid ? 8 : -8;
  var dh = ind.don.high[i], dl = ind.don.low[i];
  if (dh !== null && c.c > dh) { score += 7; reasons.push(o.breakout + '-bar high breakout'); }
  else if (dl !== null && c.c < dl) { score -= 7; reasons.push(o.breakout + '-bar low breakdown'); }

  // Trend strength (±15 / damping)
  if (adx >= 25) {
    var pdi = ind.adx.pdi[i], mdi = ind.adx.mdi[i];
    score += pdi > mdi ? 15 : -15;
    reasons.push('ADX ' + adx.toFixed(1) + ' — strong ' + (pdi > mdi ? 'up' : 'down') + 'trend');
  } else if (adx < 18) {
    score *= 0.7;
    reasons.push('ADX ' + adx.toFixed(1) + ' — choppy market, score damped');
  }

  score = Math.max(-100, Math.min(100, Math.round(score)));

  var direction = 'NEUTRAL';
  if (score >= o.threshold && emaUp) direction = 'BUY';
  else if (score <= -o.threshold && !emaUp) direction = 'SELL';

  var entry = c.c, sl = null, tp = null;
  if (direction === 'BUY') { sl = entry - o.slAtr * atr; tp = entry + o.slAtr * atr * o.rr; }
  if (direction === 'SELL') { sl = entry + o.slAtr * atr; tp = entry - o.slAtr * atr * o.rr; }

  return {
    time: c.t,
    direction: direction,
    score: score,
    confidence: Math.abs(score),
    price: entry,
    entry: entry,
    sl: sl,
    tp: tp,
    atr: atr,
    rsi: rsi,
    adx: adx,
    macdHist: h,
    emaFast: ef,
    emaSlow: es,
    emaTrend: et,
    trend: emaUp ? 'UP' : 'DOWN',
    reasons: reasons
  };
}

/** Analyses the most recent bar. Pass closed candles only for live signals. */
function mpAnalyze(candles, opts) {
  if (!candles || candles.length < mpMinBars(opts)) {
    return { direction: 'NEUTRAL', score: 0, confidence: 0, reasons: ['Not enough history (' + (candles ? candles.length : 0) + ' bars)'], insufficient: true };
  }
  var ind = mpComputeIndicators(candles, opts);
  return mpScoreAt(candles, ind, candles.length - 1) || { direction: 'NEUTRAL', score: 0, confidence: 0, reasons: ['Indicators warming up'], insufficient: true };
}

/**
 * Decides whether a bar's direction is a *fresh* signal, so one trend does not fire
 * repeatedly when the score dips briefly into neutral and back.
 * Fresh = a BUY/SELL that flips the last signal's direction, or repeats it after
 * `rearmBars` consecutive neutral bars. `state` ({ lastDir, neutralRun }) is updated in place.
 */
var MP_REARM_BARS = 12;
function mpFreshSignal(state, dir, rearmBars) {
  rearmBars = rearmBars || MP_REARM_BARS;
  if (!state.lastDir) { state.lastDir = 'NEUTRAL'; state.neutralRun = rearmBars; }
  if (dir === 'NEUTRAL') { state.neutralRun = (state.neutralRun || 0) + 1; return false; }
  var fresh = dir !== state.lastDir || state.neutralRun >= rearmBars;
  state.lastDir = dir;
  state.neutralRun = 0;
  return fresh;
}
