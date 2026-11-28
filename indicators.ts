// Indicator maths reused from the HSK AI Trader dashboard (EMA, RSI, MACD, Bollinger, ATR).
export type Candle = { open: number; high: number; low: number; close: number; volume: number; time: number };
export type Macd = { macd: number; signal: number; histogram: number };
export type Bands = { upper: number; middle: number; lower: number };

export function calculateEMA(values: number[], period: number): number {
  if (values.length === 0) return 0;
  const m = 2 / (period + 1);
  let r = values[0];
  for (let i = 1; i < values.length; i++) r = values[i] * m + r * (1 - m);
  return r;
}

export function calculateRSI(values: number[], period = 14): number {
  if (values.length <= period) return 50;
  let gains = 0, losses = 0;
  for (let i = values.length - period; i < values.length; i++) {
    const c = values[i] - values[i - 1];
    if (c > 0) gains += c; else losses -= c;
  }
  if (gains === 0 && losses === 0) return 50;
  if (losses === 0) return 100;
  return 100 - 100 / (1 + gains / losses);
}

export function calculateMACD(values: number[]): Macd {
  if (values.length < 35) return { macd: 0, signal: 0, histogram: 0 };
  const mv: number[] = [];
  for (let i = 25; i < values.length; i++) {
    const s = values.slice(0, i + 1);
    mv.push(calculateEMA(s, 12) - calculateEMA(s, 26));
  }
  const macd = mv[mv.length - 1] ?? 0;
  const signal = calculateEMA(mv, 9);
  return { macd, signal, histogram: macd - signal };
}

export function calculateBollingerBands(values: number[]): Bands {
  if (values.length < 20) return { upper: 0, middle: 0, lower: 0 };
  const r = values.slice(-20);
  const mid = r.reduce((a, b) => a + b, 0) / r.length;
  const v = r.reduce((a, b) => a + (b - mid) ** 2, 0) / r.length;
  const d = Math.sqrt(v);
  return { upper: mid + 2 * d, middle: mid, lower: mid - 2 * d };
}

export function calculateATR(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 0;
  const ranges = candles.slice(1).map((c, i) => {
    const pc = candles[i].close;
    return Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc));
  });
  const r = ranges.slice(-period);
  return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0;
}

export function trendOf(closes: number[]): "Bullish" | "Bearish" | "Neutral" {
  if (closes.length < 50) return "Neutral";
  const e20 = calculateEMA(closes, 20), e50 = calculateEMA(closes, 50);
  const last = closes[closes.length - 1];
  if (last > e20 && e20 > e50) return "Bullish";
  if (last < e20 && e20 < e50) return "Bearish";
  return "Neutral";
}
