export type RiskLevel = "low" | "medium" | "high";

export type Settings = {
  riskLevel: RiskLevel;
  positionSizeUsd: number; // USDT per entry
  intervalSec: number; // agent loop frequency
  targets: string[]; // pair ids, e.g. ["WHSK/USDT"]
  paused: boolean;
  killSwitch: boolean;
  dryRun: boolean; // chat-level switch; live also needs DRY_RUN=false in env + a funded wallet
  strategies: { signals: boolean; arbitrage: boolean };
  overrides: Partial<RiskParams>;
  updatedAt: string;
};

export type RiskParams = {
  maxTradeUsd: number;
  maxPositionUsd: number; // per pair
  maxTotalExposureUsd: number;
  stopAtr: number;
  targetAtr: number;
  maxTradesPerHour: number;
  dailyLossLimitUsd: number;
  slippageBps: number;
  maxPriceImpactPct: number;
  minConfidence: number;
  maxPoolRefDeviationPct: number;
  arbBufferPct: number;
};

export type Signal = {
  side: "LONG" | "SHORT" | "WAIT";
  confidence: number | null;
  bullScore: number;
  bearScore: number;
  bullishFrames: number;
  bearishFrames: number;
  rsi: number; ema20: number; ema50: number; macdHist: number; atr: number; atrPct: number;
  bbUpper: number; bbLower: number;
  trends: Record<string, string>;
  reasons: string[];
};

export type MarketSnapshot = {
  pair: string;
  testnetPrice: number | null;
  mainnetPrice: number | null;
  refPrice: number | null;
  refBid: number | null;
  refAsk: number | null;
  refSource: string;
  liquidity: string;
  block: string;
  dexBuyPrice: number | null; // effective USDT per base when buying `size`
  dexSellPrice: number | null;
  priceImpactPct: number | null;
  poolRefDeviationPct: number | null;
  testnetVsMainnetPct: number | null;
  signal: Signal | null;
  error?: string;
};

export type ArbOpportunity = {
  time: string;
  pair: string;
  kind: "DEX_CHEAP_VS_REF" | "DEX_RICH_VS_REF" | "TESTNET_VS_MAINNET" | "HSKSWAP_MAINNET_VS_REF" | "ROUTE";
  direction: "BUY" | "SELL" | "INFO";
  grossEdgePct: number;
  costPct: number;
  netEdgePct: number;
  actionable: boolean;
  note: string;
};

export type Position = {
  id: string; pair: string; qty: number; entryPrice: number; entryUsd: number;
  stop: number; target: number; openedAt: string; mode: "DRY" | "LIVE"; txHash?: string; reason: string;
  markPrice?: number; unrealizedPnl?: number;
};

export type Trade = {
  id: string; time: string; pair: string; side: "BUY" | "SELL"; qty: number; price: number; usd: number;
  reason: string; mode: "DRY" | "LIVE" | "WALLET"; txHash?: string; pnl?: number; gasUsd?: number; wallet?: string;
};

export type LogLine = { time: string; level: "info" | "warn" | "error" | "trade"; msg: string };

export type AgentState = {
  version: 1;
  heartbeat: string | null;
  tick: number;
  mode: string;
  live: boolean;
  wallet: { address: string | null; balances: Record<string, number>; gasOk: boolean };
  paper: { USDT: number; holdings: Record<string, number> };
  positions: Position[];
  trades: Trade[];
  markets: Record<string, MarketSnapshot>;
  arbs: ArbOpportunity[];
  realizedPnl: number;
  daily: { date: string; realized: number };
  equity: { t: string; v: number }[];
  logs: LogLine[];
  risk: RiskParams | null;
  riskStatus: { haltedReason: string | null; tradesLastHour: number; exposureUsd: number; dailyPnl: number };
};
