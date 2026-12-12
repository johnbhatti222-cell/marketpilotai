// GENERATED from shared/indicators.js by scripts/sync-shared.mjs — edit the shared file, not this copy.
/* MarketPilot AI — technical indicators (shared).
 * Candle shape: { t: epochMs, o, h, l, c, v }.
 * Every function returns an array aligned with its input; warm-up slots are null.
 */

function mpSma(values, period) {
  var out = new Array(values.length).fill(null);
  var sum = 0;
  for (var i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function mpEma(values, period) {
  var out = new Array(values.length).fill(null);
  if (values.length < period) return out;
  var k = 2 / (period + 1);
  var seed = 0;
  for (var i = 0; i < period; i++) seed += values[i];
  var prev = seed / period;
  out[period - 1] = prev;
  for (var j = period; j < values.length; j++) {
    prev = values[j] * k + prev * (1 - k);
    out[j] = prev;
  }
  return out;
}

/** EMA over a series that itself has leading nulls (e.g. MACD line). */
function mpEmaSparse(values, period) {
  var start = 0;
  while (start < values.length && values[start] === null) start++;
  var tail = mpEma(values.slice(start), period);
  return new Array(start).fill(null).concat(tail);
}

/** Wilder RSI. */
function mpRsi(closes, period) {
  period = period || 14;
  var out = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  var gain = 0, loss = 0;
  for (var i = 1; i <= period; i++) {
    var d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d; else loss -= d;
  }
  gain /= period; loss /= period;
  out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (var j = period + 1; j < closes.length; j++) {
    var diff = closes[j] - closes[j - 1];
    gain = (gain * (period - 1) + Math.max(diff, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-diff, 0)) / period;
    out[j] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

function mpMacd(closes, fast, slow, signal) {
  fast = fast || 12; slow = slow || 26; signal = signal || 9;
  var ef = mpEma(closes, fast), es = mpEma(closes, slow);
  var line = closes.map(function (_, i) {
    return ef[i] === null || es[i] === null ? null : ef[i] - es[i];
  });
  var sig = mpEmaSparse(line, signal);
  var hist = line.map(function (v, i) {
    return v === null || sig[i] === null ? null : v - sig[i];
  });
  return { macd: line, signal: sig, hist: hist };
}

function mpTrueRange(candles) {
  return candles.map(function (c, i) {
    if (i === 0) return c.h - c.l;
    var pc = candles[i - 1].c;
    return Math.max(c.h - c.l, Math.abs(c.h - pc), Math.abs(c.l - pc));
  });
}

/** Wilder ATR. */
function mpAtr(candles, period) {
  period = period || 14;
  var tr = mpTrueRange(candles);
  var out = new Array(candles.length).fill(null);
  if (candles.length < period) return out;
  var prev = 0;
  for (var i = 0; i < period; i++) prev += tr[i];
  prev /= period;
  out[period - 1] = prev;
  for (var j = period; j < candles.length; j++) {
    prev = (prev * (period - 1) + tr[j]) / period;
    out[j] = prev;
  }
  return out;
}

function mpBollinger(closes, period, mult) {
  period = period || 20; mult = mult || 2;
  var mid = mpSma(closes, period);
  var upper = [], lower = [];
  for (var i = 0; i < closes.length; i++) {
    if (mid[i] === null) { upper.push(null); lower.push(null); continue; }
    var v = 0;
    for (var j = i - period + 1; j <= i; j++) v += Math.pow(closes[j] - mid[i], 2);
    var sd = Math.sqrt(v / period);
    upper.push(mid[i] + mult * sd);
    lower.push(mid[i] - mult * sd);
  }
  return { mid: mid, upper: upper, lower: lower };
}

/** Wilder ADX with +DI / -DI. */
function mpAdx(candles, period) {
  period = period || 14;
  var n = candles.length;
  var adx = new Array(n).fill(null), pdi = new Array(n).fill(null), mdi = new Array(n).fill(null);
  if (n < period * 2 + 1) return { adx: adx, pdi: pdi, mdi: mdi };
  var tr = mpTrueRange(candles);
  var pdm = [0], mdm = [0];
  for (var i = 1; i < n; i++) {
    var up = candles[i].h - candles[i - 1].h;
    var dn = candles[i - 1].l - candles[i].l;
    pdm.push(up > dn && up > 0 ? up : 0);
    mdm.push(dn > up && dn > 0 ? dn : 0);
  }
  var str = 0, sp = 0, sm = 0;
  for (var k = 1; k <= period; k++) { str += tr[k]; sp += pdm[k]; sm += mdm[k]; }
  var dx = new Array(n).fill(null);
  for (var j = period; j < n; j++) {
    if (j > period) {
      str = str - str / period + tr[j];
      sp = sp - sp / period + pdm[j];
      sm = sm - sm / period + mdm[j];
    }
    var p = str ? 100 * sp / str : 0, m = str ? 100 * sm / str : 0;
    pdi[j] = p; mdi[j] = m;
    dx[j] = p + m ? 100 * Math.abs(p - m) / (p + m) : 0;
  }
  var first = period * 2 - 1, seed = 0;
  for (var a = period; a <= first; a++) seed += dx[a];
  var prev = seed / period;
  adx[first] = prev;
  for (var b = first + 1; b < n; b++) {
    prev = (prev * (period - 1) + dx[b]) / period;
    adx[b] = prev;
  }
  return { adx: adx, pdi: pdi, mdi: mdi };
}

/** Highest high / lowest low over the previous `period` bars (excluding the current bar). */
function mpDonchianPrev(candles, period) {
  var hi = [], lo = [];
  for (var i = 0; i < candles.length; i++) {
    if (i < period) { hi.push(null); lo.push(null); continue; }
    var h = -Infinity, l = Infinity;
    for (var j = i - period; j < i; j++) { h = Math.max(h, candles[j].h); l = Math.min(l, candles[j].l); }
    hi.push(h); lo.push(l);
  }
  return { high: hi, low: lo };
}

/** Aggregates candles into a larger bucket (e.g. 1h → 4h), aligned to UTC. */
function mpResample(candles, bucketMs) {
  var out = [], cur = null;
  for (var i = 0; i < candles.length; i++) {
    var c = candles[i];
    var bt = Math.floor(c.t / bucketMs) * bucketMs;
    if (!cur || cur.t !== bt) {
      if (cur) out.push(cur);
      cur = { t: bt, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v || 0 };
    } else {
      cur.h = Math.max(cur.h, c.h); cur.l = Math.min(cur.l, c.l); cur.c = c.c; cur.v += c.v || 0;
    }
  }
  if (cur) out.push(cur);
  return out;
}
