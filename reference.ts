// Off-chain reference prices: HashKey Global (primary, lists HSKUSDT + ETHUSDT) with Binance fallback.
import { APP } from "./config";
import type { Candle } from "./indicators";

async function getJson(url: string, timeoutMs = 8000): Promise<any> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: "no-store" });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    const j = await r.json();
    if (j && typeof j === "object" && !Array.isArray(j) && ("code" in j) && j.code !== 0 && j.code !== "0" && !("price" in j)) throw new Error(`api error ${JSON.stringify(j).slice(0, 120)}`);
    return j;
  } finally {
    clearTimeout(t);
  }
}

export type RefTicker = { source: string; price: number; bid: number; ask: number };

export async function refTicker(symbol: string): Promise<RefTicker> {
  try {
    const j = await getJson(`${APP.hashkeyApi}/quote/v1/ticker/24hr?symbol=${symbol}`);
    const t = Array.isArray(j) ? j[0] : j;
    const price = Number(t.c);
    if (price > 0) return { source: "HashKey Global", price, bid: Number(t.b) || price, ask: Number(t.a) || price };
  } catch {}
  for (const base of APP.binanceApis) {
    try {
      const j = await getJson(`${base}/api/v3/ticker/bookTicker?symbol=${symbol}`);
      const bid = Number(j.bidPrice), ask = Number(j.askPrice);
      if (bid > 0 && ask > 0) return { source: `Binance (${new URL(base).host})`, price: (bid + ask) / 2, bid, ask };
    } catch {}
  }
  throw new Error(`no reference price for ${symbol}`);
}

/** Closed candles only: the still-forming last candle is dropped so signals don't flicker. */
export async function refCandles(symbol: string, interval: string, limit = 120): Promise<Candle[]> {
  const parse = (rows: any[]): Candle[] =>
    rows.map((k) => ({ time: Number(k[0]), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] })).slice(0, -1);
  try {
    const j = await getJson(`${APP.hashkeyApi}/quote/v1/klines?symbol=${symbol}&interval=${interval}&limit=${limit + 1}`);
    if (Array.isArray(j) && j.length > 5) return parse(j);
  } catch {}
  for (const base of APP.binanceApis) {
    try {
      const j = await getJson(`${base}/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit + 1}`);
      if (Array.isArray(j) && j.length > 5) return parse(j);
    } catch {}
  }
  throw new Error(`no candles for ${symbol} ${interval}`);
}
