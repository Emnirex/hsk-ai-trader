import type { AgentState, RiskLevel, RiskParams, Settings } from "./types";

export const RISK_PRESETS: Record<RiskLevel, RiskParams> = {
  low:    { maxTradeUsd: 25,  maxPositionUsd: 100, maxTotalExposureUsd: 150, stopAtr: 1.0, targetAtr: 2.0, maxTradesPerHour: 2, dailyLossLimitUsd: 10, slippageBps: 50,  maxPriceImpactPct: 0.5, minConfidence: 80, maxPoolRefDeviationPct: 5,  arbBufferPct: 0.5 },
  medium: { maxTradeUsd: 50,  maxPositionUsd: 250, maxTotalExposureUsd: 400, stopAtr: 1.5, targetAtr: 3.0, maxTradesPerHour: 4, dailyLossLimitUsd: 25, slippageBps: 100, maxPriceImpactPct: 1.0, minConfidence: 65, maxPoolRefDeviationPct: 10, arbBufferPct: 0.3 },
  high:   { maxTradeUsd: 100, maxPositionUsd: 500, maxTotalExposureUsd: 800, stopAtr: 2.0, targetAtr: 4.0, maxTradesPerHour: 8, dailyLossLimitUsd: 50, slippageBps: 200, maxPriceImpactPct: 2.0, minConfidence: 50, maxPoolRefDeviationPct: 20, arbBufferPct: 0.2 },
};

export const riskParams = (s: Settings): RiskParams => ({ ...RISK_PRESETS[s.riskLevel], ...s.overrides });

export function exposureUsd(state: AgentState, pair?: string) {
  return state.positions.filter((p) => !pair || p.pair === pair).reduce((a, p) => a + (p.markPrice ?? p.entryPrice) * p.qty, 0);
}

export function tradesLastHour(state: AgentState) {
  const since = Date.now() - 3600_000;
  return state.trades.filter((t) => t.side === "BUY" && t.mode !== "WALLET" && Date.parse(t.time) > since).length;
}

export function dailyPnl(state: AgentState) {
  const unreal = state.positions.reduce((a, p) => a + (p.unrealizedPnl ?? 0), 0);
  return state.daily.realized + unreal;
}

/** Global gate for NEW entries. Exits (stop-loss / take-profit / kill switch) are never blocked. */
export function entryGate(state: AgentState, s: Settings, r: RiskParams): string | null {
  if (s.killSwitch) return "kill switch is ON";
  if (s.paused) return "agent paused";
  const d = dailyPnl(state);
  if (d <= -r.dailyLossLimitUsd) return `daily loss limit hit (${d.toFixed(2)} <= -${r.dailyLossLimitUsd})`;
  if (tradesLastHour(state) >= r.maxTradesPerHour) return `max ${r.maxTradesPerHour} entries/hour reached`;
  return null;
}

/** Per-trade check. Returns the allowed USDT size (possibly reduced) or a rejection reason. */
export function sizeTrade(state: AgentState, s: Settings, r: RiskParams, pair: string, wantUsd: number, cashUsd: number): { usd: number } | { reject: string } {
  let usd = Math.min(wantUsd, r.maxTradeUsd);
  usd = Math.min(usd, r.maxPositionUsd - exposureUsd(state, pair));
  usd = Math.min(usd, r.maxTotalExposureUsd - exposureUsd(state));
  usd = Math.min(usd, cashUsd * 0.98);
  if (usd < 1) return { reject: `size too small after caps (pair cap $${r.maxPositionUsd}, total cap $${r.maxTotalExposureUsd}, cash $${cashUsd.toFixed(2)})` };
  return { usd: Math.floor(usd * 100) / 100 };
}
