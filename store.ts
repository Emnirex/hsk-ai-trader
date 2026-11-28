// Tiny JSON-file store shared by the agent worker and the Next.js API routes.
import fs from "node:fs";
import path from "node:path";
import { APP, PAIRS } from "./config";
import type { AgentState, Settings, Trade } from "./types";

const dir = () => path.resolve(process.cwd(), APP.dataDir);
const file = (n: string) => path.join(dir(), n);

function readJson<T>(name: string, fallback: T): T {
  try { return JSON.parse(fs.readFileSync(file(name), "utf8")) as T; } catch { return fallback; }
}
function writeJson(name: string, data: unknown) {
  fs.mkdirSync(dir(), { recursive: true });
  const tmp = file(name + ".tmp");
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file(name)); // atomic replace
}

export const DEFAULT_SETTINGS: Settings = {
  riskLevel: "medium",
  positionSizeUsd: 25,
  intervalSec: 30,
  targets: PAIRS.map((p) => p.id),
  paused: false,
  killSwitch: false,
  dryRun: true,
  strategies: { signals: true, arbitrage: true },
  overrides: {},
  updatedAt: new Date().toISOString(),
};

export function emptyState(): AgentState {
  return {
    version: 1, heartbeat: null, tick: 0, mode: "not started", live: false,
    wallet: { address: null, balances: {}, gasOk: false },
    paper: { USDT: APP.startPaperUsdt, holdings: {} },
    positions: [], trades: [], markets: {}, arbs: [], realizedPnl: 0,
    daily: { date: new Date().toISOString().slice(0, 10), realized: 0 },
    equity: [], logs: [], risk: null,
    riskStatus: { haltedReason: null, tradesLastHour: 0, exposureUsd: 0, dailyPnl: 0 },
  };
}

export const loadSettings = (): Settings => ({ ...DEFAULT_SETTINGS, ...readJson<Partial<Settings>>("settings.json", {}) });
export const saveSettings = (s: Settings) => writeJson("settings.json", { ...s, updatedAt: new Date().toISOString() });

function mergeWalletTrades(state: AgentState): AgentState {
  const extra = readJson<Trade[]>("wallet-trades.json", []);
  if (!extra.length) return state;
  const seen = new Set(state.trades.map((t) => t.txHash || t.id));
  const add = extra.filter((t) => !seen.has(t.txHash || t.id));
  if (!add.length) return state;
  return { ...state, trades: [...add, ...state.trades].slice(0, 500) };
}

export const loadState = (): AgentState => mergeWalletTrades({ ...emptyState(), ...readJson<Partial<AgentState>>("state.json", {}) });
export const saveState = (s: AgentState) => writeJson("state.json", mergeWalletTrades(s));

export function recordWalletTrade(trade: Trade) {
  const list = readJson<Trade[]>("wallet-trades.json", []);
  if (trade.txHash && list.some((t) => t.txHash === trade.txHash)) return trade;
  list.unshift(trade);
  writeJson("wallet-trades.json", list.slice(0, 500));
  const state = loadState(); // mergeWalletTrades pulls the new row in
  const tag = trade.txHash ?? trade.id;
  if (!state.logs.some((l) => l.msg.includes(tag))) {
    state.logs.unshift({ time: trade.time, level: "trade", msg: `WALLET ${trade.side} ${trade.qty} ${trade.pair} @ ${trade.price} ($${trade.usd.toFixed(2)}) ${trade.reason}${trade.txHash ? ` | ${trade.txHash}` : ""}` });
    state.logs = state.logs.slice(0, 300);
  }
  writeJson("state.json", state);
  return trade;
}

/** Commands that must be executed by the agent (e.g. closing positions) go through a queue file. */
export type QueuedCommand = { id: string; type: "CLOSE" | "BUY"; pair: string | "ALL"; reason: string; time: string; usd?: number };
export function enqueue(cmd: Omit<QueuedCommand, "id" | "time">) {
  const q = readJson<QueuedCommand[]>("commands.json", []);
  q.push({ ...cmd, id: Math.random().toString(36).slice(2, 10), time: new Date().toISOString() });
  writeJson("commands.json", q);
}
export function drainQueue(): QueuedCommand[] {
  const q = readJson<QueuedCommand[]>("commands.json", []);
  if (q.length) writeJson("commands.json", []);
  return q;
}
