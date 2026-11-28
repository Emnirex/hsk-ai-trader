// Spread / arbitrage detection.
// 1) HSKSwap(-fork) pool vs CEX reference (HashKey Global / Binance) using EXECUTABLE QuoterV2 prices
//    for the actual trade size, so pool fee + price impact are already inside the numbers.
// 2) Testnet pool vs real HSKSwap mainnet pool (informational: assets can't move between the two).
// 3) Alternate route through another pool (base -> WETH/WHSK -> USDT) vs the direct pool.
import type { ArbOpportunity, MarketSnapshot, RiskParams } from "./types";

export const CEX_FEE_PCT = 0.1; // hedge leg cost assumption (not executed by the agent)

export function findArbs(m: MarketSnapshot, sizeUsd: number, gasUsd: number, r: RiskParams, routeQuotes: { route: string; sellPrice: number }[] = []): ArbOpportunity[] {
  const out: ArbOpportunity[] = [];
  const time = new Date().toISOString();
  const gasPct = sizeUsd > 0 ? (gasUsd / sizeUsd) * 100 : 0;
  const cost = gasPct + CEX_FEE_PCT + r.arbBufferPct;
  const dev = m.poolRefDeviationPct ?? 0;
  const tooFar = Math.abs(dev) > r.maxPoolRefDeviationPct;
  const sane = (note: string) => (tooFar ? `${note}. BLOCKED: pool is ${dev.toFixed(1)}% from reference (> ${r.maxPoolRefDeviationPct}% sanity cap, likely stale/thin testnet pool)` : note);

  if (m.dexBuyPrice && m.refBid) {
    const gross = ((m.refBid - m.dexBuyPrice) / m.dexBuyPrice) * 100;
    const net = gross - cost;
    if (gross > 0) out.push({ time, pair: m.pair, kind: "DEX_CHEAP_VS_REF", direction: "BUY", grossEdgePct: gross, costPct: cost, netEdgePct: net,
      actionable: net > 0 && !tooFar, note: sane(`Buy on DEX at ${m.dexBuyPrice.toPrecision(5)} vs ref bid ${m.refBid.toPrecision(5)}`) });
  }
  if (m.dexSellPrice && m.refAsk) {
    const gross = ((m.dexSellPrice - m.refAsk) / m.refAsk) * 100;
    const net = gross - cost;
    if (gross > 0) out.push({ time, pair: m.pair, kind: "DEX_RICH_VS_REF", direction: "SELL", grossEdgePct: gross, costPct: cost, netEdgePct: net,
      actionable: net > 0 && !tooFar, note: sane(`Sell on DEX at ${m.dexSellPrice.toPrecision(5)} vs ref ask ${m.refAsk.toPrecision(5)} (needs inventory)`) });
  }
  if (m.testnetPrice && m.mainnetPrice) {
    const gross = ((m.testnetPrice - m.mainnetPrice) / m.mainnetPrice) * 100;
    out.push({ time, pair: m.pair, kind: "TESTNET_VS_MAINNET", direction: "INFO", grossEdgePct: gross, costPct: 0, netEdgePct: gross, actionable: false,
      note: `Testnet pool ${m.testnetPrice.toPrecision(5)} vs HSKSwap mainnet ${m.mainnetPrice.toPrecision(5)} (monitor only)` });
  }
  if (m.mainnetPrice && m.refPrice) {
    const gross = ((m.mainnetPrice - m.refPrice) / m.refPrice) * 100;
    out.push({ time, pair: m.pair, kind: "HSKSWAP_MAINNET_VS_REF", direction: "INFO", grossEdgePct: gross, costPct: 0.3 + CEX_FEE_PCT, netEdgePct: Math.abs(gross) - 0.3 - CEX_FEE_PCT, actionable: false,
      note: `Real HSKSwap mainnet pool ${m.mainnetPrice.toPrecision(5)} vs ${m.refSource} ${m.refPrice.toPrecision(5)} (read-only: agent never trades mainnet)` });
  }
  for (const rq of routeQuotes) {
    if (!m.dexSellPrice) continue;
    const gross = ((rq.sellPrice - m.dexSellPrice) / m.dexSellPrice) * 100;
    out.push({ time, pair: m.pair, kind: "ROUTE", direction: gross > 0 ? "SELL" : "INFO", grossEdgePct: gross, costPct: gasPct, netEdgePct: gross - gasPct,
      actionable: false, note: `Route ${rq.route} sells at ${rq.sellPrice.toPrecision(5)} vs direct ${m.dexSellPrice.toPrecision(5)}` });
  }
  return out;
}
