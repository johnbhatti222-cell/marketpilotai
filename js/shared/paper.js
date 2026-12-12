// GENERATED from shared/paper.js by scripts/sync-shared.mjs — edit the shared file, not this copy.
/* MarketPilot AI — paper-trading maths (shared).
 * Position shape: { id, symbol, side: 'BUY'|'SELL', qty, entry, sl, tp, openTime }
 */

function mpDir(side) { return side === 'SELL' ? -1 : 1; }

/** Quantity that loses `riskPct` % of equity if the stop is hit, rounded down to the lot step. */
function mpPositionSize(equity, riskPct, entry, sl, inst) {
  var stopDist = Math.abs(entry - sl);
  if (!(stopDist > 0) || !(equity > 0) || !(riskPct > 0)) return 0;
  var usdPerUnit = mpUsdPerUnit(inst, entry);
  var risk = equity * riskPct / 100;
  var raw = risk / (stopDist * usdPerUnit);
  var step = (inst && inst.lotStep) || 1;
  var qty = Math.floor(raw / step + 1e-9) * step;
  return Number(qty.toFixed(8));
}

/** Unrealised / realised P&L in USD. */
function mpPnl(pos, price, inst) {
  var raw = (Number(price) - Number(pos.entry)) * Number(pos.qty) * mpDir(pos.side);
  return raw * mpUsdPerUnit(inst, Number(price));
}

/** Returns an error message, or '' when the order is valid. */
function mpValidateOrder(side, entry, sl, tp) {
  if (side !== 'BUY' && side !== 'SELL') return 'Side must be BUY or SELL.';
  if (!(entry > 0)) return 'No market price available for this instrument.';
  var d = mpDir(side);
  if (sl !== null && sl !== undefined && sl !== '' && (Number(sl) - entry) * d >= 0) {
    return side === 'BUY' ? 'Stop loss must be below the entry price for a BUY.' : 'Stop loss must be above the entry price for a SELL.';
  }
  if (tp !== null && tp !== undefined && tp !== '' && (Number(tp) - entry) * d <= 0) {
    return side === 'BUY' ? 'Take profit must be above the entry price for a BUY.' : 'Take profit must be below the entry price for a SELL.';
  }
  return '';
}

/**
 * Scans candles that started after the position opened and reports the first SL/TP touch.
 * If one bar touches both, the stop is assumed to fill first (conservative).
 */
function mpCheckExit(pos, candles) {
  var d = mpDir(pos.side);
  var sl = pos.sl === '' || pos.sl === null ? null : Number(pos.sl);
  var tp = pos.tp === '' || pos.tp === null ? null : Number(pos.tp);
  var open = Number(pos.openTime);
  for (var i = 0; i < candles.length; i++) {
    var c = candles[i];
    if (c.t <= open) continue;
    var hitSl = sl !== null && (d === 1 ? c.l <= sl : c.h >= sl);
    var hitTp = tp !== null && (d === 1 ? c.h >= tp : c.l <= tp);
    if (hitSl) return { reason: 'SL', price: sl, time: c.t };
    if (hitTp) return { reason: 'TP', price: tp, time: c.t };
  }
  return null;
}

/** Account summary from trades (rows with status OPEN/CLOSED) and a price lookup. */
function mpAccountSummary(initialBalance, trades, priceOf) {
  var realized = 0, open = 0, wins = 0, losses = 0, closedCount = 0, grossWin = 0, grossLoss = 0;
  var positions = [];
  trades.forEach(function (t) {
    if (t.status === 'CLOSED') {
      var p = Number(t.pnl) || 0;
      realized += p; closedCount++;
      if (p > 0) { wins++; grossWin += p; } else { losses++; grossLoss -= p; }
    } else if (t.status === 'OPEN') {
      var inst = mpInstrument(t.symbol);
      var px = priceOf(t.symbol);
      var u = px ? mpPnl(t, px, inst) : 0;
      open += u;
      var copy = {};
      for (var k in t) copy[k] = t[k];
      copy.mark = px || null;
      copy.upnl = u;
      positions.push(copy);
    }
  });
  var balance = Number(initialBalance) + realized;
  return {
    initialBalance: Number(initialBalance),
    balance: balance,
    equity: balance + open,
    openPnl: open,
    realizedPnl: realized,
    closedTrades: closedCount,
    winRate: closedCount ? wins / closedCount * 100 : 0,
    profitFactor: grossLoss ? grossWin / grossLoss : (grossWin ? Infinity : 0),
    positions: positions
  };
}
