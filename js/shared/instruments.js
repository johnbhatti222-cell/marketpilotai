// GENERATED from shared/instruments.js by scripts/sync-shared.mjs — edit the shared file, not this copy.
/* MarketPilot AI — instrument catalogue (shared by frontend + Apps Script backend).
 * Plain script (no modules) so the same file runs in the browser, in Apps Script (V8) and in Node tests.
 *
 * quote:   currency P&L is denominated in. 'USD' → P&L is native USD.
 *          For USD-base pairs (USDJPY, USDCAD...) P&L is converted back to USD by dividing by price.
 * lotStep: smallest tradable quantity step for paper orders.
 * digits:  price display precision.
 * yahoo / kraken / twelve / binance: provider-specific symbols.
 */
var MP_INSTRUMENTS = [
  // Forex
  { symbol: 'EURUSD', name: 'Euro / US Dollar', market: 'forex', quote: 'USD', digits: 5, lotStep: 1000, yahoo: 'EURUSD=X', twelve: 'EUR/USD' },
  { symbol: 'GBPUSD', name: 'British Pound / US Dollar', market: 'forex', quote: 'USD', digits: 5, lotStep: 1000, yahoo: 'GBPUSD=X', twelve: 'GBP/USD' },
  { symbol: 'USDJPY', name: 'US Dollar / Japanese Yen', market: 'forex', quote: 'JPY', digits: 3, lotStep: 1000, yahoo: 'JPY=X', twelve: 'USD/JPY' },
  { symbol: 'AUDUSD', name: 'Australian Dollar / US Dollar', market: 'forex', quote: 'USD', digits: 5, lotStep: 1000, yahoo: 'AUDUSD=X', twelve: 'AUD/USD' },
  { symbol: 'USDCAD', name: 'US Dollar / Canadian Dollar', market: 'forex', quote: 'CAD', digits: 5, lotStep: 1000, yahoo: 'CAD=X', twelve: 'USD/CAD' },
  { symbol: 'USDCHF', name: 'US Dollar / Swiss Franc', market: 'forex', quote: 'CHF', digits: 5, lotStep: 1000, yahoo: 'CHF=X', twelve: 'USD/CHF' },
  // Gold
  { symbol: 'XAUUSD', name: 'Gold spot / US Dollar', market: 'gold', quote: 'USD', digits: 2, lotStep: 0.01, yahoo: 'GC=F', twelve: 'XAU/USD' },
  // Crypto
  { symbol: 'BTCUSD', name: 'Bitcoin', market: 'crypto', quote: 'USD', digits: 2, lotStep: 0.0001, yahoo: 'BTC-USD', kraken: 'XBTUSD', binance: 'BTCUSDT', twelve: 'BTC/USD' },
  { symbol: 'ETHUSD', name: 'Ethereum', market: 'crypto', quote: 'USD', digits: 2, lotStep: 0.001, yahoo: 'ETH-USD', kraken: 'ETHUSD', binance: 'ETHUSDT', twelve: 'ETH/USD' },
  { symbol: 'SOLUSD', name: 'Solana', market: 'crypto', quote: 'USD', digits: 3, lotStep: 0.01, yahoo: 'SOL-USD', kraken: 'SOLUSD', binance: 'SOLUSDT', twelve: 'SOL/USD' },
  { symbol: 'XRPUSD', name: 'XRP', market: 'crypto', quote: 'USD', digits: 4, lotStep: 1, yahoo: 'XRP-USD', kraken: 'XRPUSD', binance: 'XRPUSDT', twelve: 'XRP/USD' },
  { symbol: 'BNBUSD', name: 'BNB', market: 'crypto', quote: 'USD', digits: 2, lotStep: 0.001, yahoo: 'BNB-USD', binance: 'BNBUSDT', twelve: 'BNB/USD' },
  // US stocks / ETFs
  { symbol: 'AAPL', name: 'Apple Inc.', market: 'stocks', quote: 'USD', digits: 2, lotStep: 1, yahoo: 'AAPL', twelve: 'AAPL' },
  { symbol: 'MSFT', name: 'Microsoft Corp.', market: 'stocks', quote: 'USD', digits: 2, lotStep: 1, yahoo: 'MSFT', twelve: 'MSFT' },
  { symbol: 'NVDA', name: 'NVIDIA Corp.', market: 'stocks', quote: 'USD', digits: 2, lotStep: 1, yahoo: 'NVDA', twelve: 'NVDA' },
  { symbol: 'TSLA', name: 'Tesla Inc.', market: 'stocks', quote: 'USD', digits: 2, lotStep: 1, yahoo: 'TSLA', twelve: 'TSLA' },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', market: 'stocks', quote: 'USD', digits: 2, lotStep: 1, yahoo: 'AMZN', twelve: 'AMZN' },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF', market: 'stocks', quote: 'USD', digits: 2, lotStep: 1, yahoo: 'SPY', twelve: 'SPY' }
];

var MP_TIMEFRAMES = {
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '4h': 4 * 60 * 60 * 1000,
  '1d': 24 * 60 * 60 * 1000
};

var MP_MARKETS = ['forex', 'crypto', 'stocks', 'gold'];

function mpInstrument(symbol) {
  var s = String(symbol || '').toUpperCase();
  for (var i = 0; i < MP_INSTRUMENTS.length; i++) {
    if (MP_INSTRUMENTS[i].symbol === s) return MP_INSTRUMENTS[i];
  }
  return null;
}

/** USD value of a 1.0 price move for 1 unit of the instrument. */
function mpUsdPerUnit(inst, price) {
  if (!inst || inst.quote === 'USD') return 1;
  return price > 0 ? 1 / price : 0; // USD-base pair: P&L in quote currency → USD
}

/** Drops the still-forming last candle so signals only use closed bars. */
function mpClosedCandles(candles, tf, now) {
  var ms = MP_TIMEFRAMES[tf] || 0;
  now = now || Date.now();
  if (!candles.length || !ms) return candles;
  var last = candles[candles.length - 1];
  return last.t + ms > now ? candles.slice(0, -1) : candles;
}

function mpRound(value, digits) {
  var f = Math.pow(10, digits);
  return Math.round(value * f) / f;
}
