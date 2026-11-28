// Signal engine ported from the HSK AI Trader dashboard: EMA20/50, RSI14, MACD, Bollinger, ATR,
// volume confirmation by candle colour, and multi-timeframe gating (>=3 of 5 frames must agree).
import { calculateATR, calculateBollingerBands, calculateEMA, calculateMACD, calculateRSI, trendOf, type Candle } from "./indicators";
import { refCandles } from "./reference";
import type { Signal } from "./types";

export const TIMEFRAMES = ["5m", "15m", "1h", "4h", "1d"] as const;

const trendCache = new Map<string, { at: number; trends: Record<string, string> }>();

export async function multiTimeframeTrends(symbol: string): Promise<Record<string, string>> {
  const c = trendCache.get(symbol);
  if (c && Date.now() - c.at < 60_000) return c.trends; // higher frames change slowly
  const trends: Record<string, string> = {};
  await Promise.all(TIMEFRAMES.map(async (tf) => {
    try { trends[tf] = trendOf((await refCandles(symbol, tf, 120)).map((k) => k.close)); } catch { trends[tf] = "Unavailable"; }
  }));
  trendCache.set(symbol, { at: Date.now(), trends });
  return trends;
}

export function computeSignal(candles: Candle[], trends: Record<string, string>, minConfidence: number): Signal {
  const closes = candles.map((k) => k.close);
  const volumes = candles.map((k) => k.volume);
  const last = candles[candles.length - 1];
  const price = last?.close ?? 0;
  const ema20 = calculateEMA(closes, 20), ema50 = calculateEMA(closes, 50);
  const rsi = calculateRSI(closes, 14);
  const macd = calculateMACD(closes);
  const bb = calculateBollingerBands(closes);
  const atr = calculateATR(candles, 14);
  const prevVols = volumes.slice(-21, -1); // latest candle excluded from its own average
  const avgVol = prevVols.length ? prevVols.reduce((a, b) => a + b, 0) / prevVols.length : 0;
  const volUp = !!last && last.volume > avgVol * 1.2;
  const bullishVolumeConfirmed = volUp && last.close > last.open;
  const bearishVolumeConfirmed = volUp && last.close < last.open;

  const bull: [boolean, string][] = [
    [price > ema20, "price > EMA20"], [ema20 > ema50, "EMA20 > EMA50"], [rsi > 50 && rsi < 70, `RSI ${rsi.toFixed(1)} in 50-70`],
    [macd.histogram > 0, "MACD histogram > 0"], [price > bb.middle && price < bb.upper, "above BB mid, below upper"], [bullishVolumeConfirmed, "green candle on high volume"],
  ];
  const bear: [boolean, string][] = [
    [price < ema20, "price < EMA20"], [ema20 < ema50, "EMA20 < EMA50"], [rsi < 50 && rsi > 30, `RSI ${rsi.toFixed(1)} in 30-50`],
    [macd.histogram < 0, "MACD histogram < 0"], [price < bb.middle && price > bb.lower, "below BB mid, above lower"], [bearishVolumeConfirmed, "red candle on high volume"],
  ];
  const bullScore = bull.filter((b) => b[0]).length;
  const bearScore = bear.filter((b) => b[0]).length;
  const tv = Object.values(trends);
  const bullishFrames = tv.filter((t) => t === "Bullish").length;
  const bearishFrames = tv.filter((t) => t === "Bearish").length;

  let side: Signal["side"] = "WAIT";
  const reasons: string[] = [];
  const bullConf = Math.round((bullScore / 6) * 100), bearConf = Math.round((bearScore / 6) * 100);
  if (closes.length < 50) reasons.push(`only ${closes.length} closed candles, need 50`);
  else if (bullScore >= 4 && bullishFrames >= 3 && bullConf >= minConfidence) { side = "LONG"; reasons.push(...bull.filter((b) => b[0]).map((b) => b[1]), `${bullishFrames}/5 timeframes bullish`); }
  else if (bearScore >= 4 && bearishFrames >= 3 && bearConf >= minConfidence) { side = "SHORT"; reasons.push(...bear.filter((b) => b[0]).map((b) => b[1]), `${bearishFrames}/5 timeframes bearish`); }
  else reasons.push(`bull ${bullScore}/6 (${bullishFrames}/5 TF), bear ${bearScore}/6 (${bearishFrames}/5 TF): no confluence, WAIT`);

  return {
    side, confidence: side === "WAIT" ? null : side === "LONG" ? bullConf : bearConf,
    bullScore, bearScore, bullishFrames, bearishFrames, rsi, ema20, ema50, macdHist: macd.histogram,
    atr, atrPct: price ? atr / price : 0, bbUpper: bb.upper, bbLower: bb.lower, trends, reasons,
  };
}
