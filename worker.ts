/**
 * HSK AI Agent worker. Runs headless (no browser needed):
 *   npm run agent        -> loop forever at settings.intervalSec
 *   npm run agent:once   -> single tick (used for smoke tests / cron)
 */
import "../lib/loadenv";

import { APP, MAINNET, PAIRS, TESTNET, TOKENS, type PairConfig } from "../lib/config";
import { readPool, quoteExactIn, testnetClient, mainnetClient, gasCostHsk, walletAddress, balances, executeSwap, POOL_ABI } from "../lib/chain";
import { refTicker, refCandles } from "../lib/reference";
import { computeSignal, multiTimeframeTrends } from "../lib/signals";
import { findArbs } from "../lib/arbitrage";
import { entryGate, riskParams, sizeTrade, tradesLastHour, exposureUsd, dailyPnl } from "../lib/risk";
import { drainQueue, loadSettings, loadState, saveState } from "../lib/store";
import type { AgentState, MarketSnapshot, Position, RiskParams, Settings, Trade } from "../lib/types";
import { parseAbi, zeroAddress, type Address } from "viem";

const ONCE = process.argv.includes("--once");
const uid = () => Math.random().toString(36).slice(2, 10);
const now = () => new Date().toISOString();

function log(st: AgentState, level: AgentState["logs"][number]["level"], msg: string) {
  st.logs.unshift({ time: now(), level, msg });
  st.logs = st.logs.slice(0, 300);
  console.log(`[${new Date().toLocaleTimeString()}] ${level.toUpperCase().padEnd(5)} ${msg}`);
}

// ---- alternate routes (base -> other base -> USDT) discovered via the factory, cached
const FACTORY_ABI = parseAbi(["function getPool(address,address,uint24) view returns (address)"]);
const routeCache = new Map<string, { via: PairConfig; pool: Address } | null>();
async function altRoute(pair: PairConfig): Promise<{ via: PairConfig; pool: Address } | null> {
  if (routeCache.has(pair.id)) return routeCache.get(pair.id)!;
  let found: { via: PairConfig; pool: Address } | null = null;
  for (const other of PAIRS) {
    if (other.id === pair.id) continue;
    const pool = await testnetClient.readContract({ address: TESTNET.factory, abi: FACTORY_ABI, functionName: "getPool", args: [pair.base.address, other.base.address, 3000] });
    if (pool !== zeroAddress) { found = { via: other, pool }; break; }
  }
  routeCache.set(pair.id, found);
  return found;
}

async function snapshot(pair: PairConfig, s: Settings, r: RiskParams, st: AgentState) {
  const m: MarketSnapshot = {
    pair: pair.id, testnetPrice: null, mainnetPrice: null, refPrice: null, refBid: null, refAsk: null, refSource: "",
    liquidity: "0", block: "", dexBuyPrice: null, dexSellPrice: null, priceImpactPct: null, poolRefDeviationPct: null,
    testnetVsMainnetPct: null, signal: null,
  };
  const errs: string[] = [];
  const [tp, mp, ref, candles, trends] = await Promise.allSettled([
    readPool(testnetClient, pair.testnetPool, pair.base, pair.quote),
    readPool(mainnetClient, pair.mainnetPool, pair.mainnetBase, pair.mainnetQuote),
    refTicker(pair.refSymbol),
    refCandles(pair.refSymbol, "5m", 120),
    multiTimeframeTrends(pair.refSymbol),
  ]);
  if (tp.status === "fulfilled") { m.testnetPrice = tp.value.price; m.liquidity = tp.value.liquidity; m.block = tp.value.block; } else errs.push(`testnet pool: ${tp.reason?.shortMessage ?? tp.reason}`);
  if (mp.status === "fulfilled") m.mainnetPrice = mp.value.price; else errs.push(`mainnet pool: ${mp.reason?.shortMessage ?? mp.reason}`);
  if (ref.status === "fulfilled") { m.refPrice = ref.value.price; m.refBid = ref.value.bid; m.refAsk = ref.value.ask; m.refSource = ref.value.source; } else errs.push(`reference: ${ref.reason}`);
  if (candles.status === "fulfilled") m.signal = computeSignal(candles.value, trends.status === "fulfilled" ? trends.value : {}, r.minConfidence);
  else errs.push(`candles: ${candles.reason}`);

  const size = Math.min(s.positionSizeUsd, r.maxTradeUsd);
  if (m.testnetPrice) {
    try {
      const buy = await quoteExactIn(testnetClient, TESTNET.quoter, pair.quote, pair.base, size, pair.fee);
      m.dexBuyPrice = size / buy.amountOutHuman;
      const baseAmt = size / m.testnetPrice;
      const sell = await quoteExactIn(testnetClient, TESTNET.quoter, pair.base, pair.quote, baseAmt, pair.fee);
      m.dexSellPrice = sell.amountOutHuman / baseAmt;
      m.priceImpactPct = ((m.dexBuyPrice - m.testnetPrice) / m.testnetPrice) * 100;
    } catch (e: any) { errs.push(`quoter: ${e.shortMessage ?? e.message}`); }
  }
  if (m.testnetPrice && m.refPrice) m.poolRefDeviationPct = ((m.testnetPrice - m.refPrice) / m.refPrice) * 100;
  if (m.testnetPrice && m.mainnetPrice) m.testnetVsMainnetPct = ((m.testnetPrice - m.mainnetPrice) / m.mainnetPrice) * 100;

  // alternate route quote (direct vs via another pool)
  const routeQuotes: { route: string; sellPrice: number }[] = [];
  try {
    const alt = await altRoute(pair);
    if (alt && m.testnetPrice) {
      const baseAmt = size / m.testnetPrice;
      const leg1 = await quoteExactIn(testnetClient, TESTNET.quoter, pair.base, alt.via.base, baseAmt, 3000);
      const leg2 = await quoteExactIn(testnetClient, TESTNET.quoter, alt.via.base, pair.quote, leg1.amountOutHuman, alt.via.fee);
      routeQuotes.push({ route: `${pair.base.symbol}->${alt.via.base.symbol}->USDT`, sellPrice: leg2.amountOutHuman / baseAmt });
    }
  } catch (e: any) { errs.push(`route: ${e.shortMessage ?? e.message}`); }

  if (errs.length) m.error = errs.join(" | ");
  return { m, routeQuotes };
}

async function hskUsd(st: AgentState) {
  return st.markets["WHSK/USDT"]?.refPrice ?? st.markets["WHSK/USDT"]?.mainnetPrice ?? 0.08;
}

async function buy(st: AgentState, pair: PairConfig, usd: number, m: MarketSnapshot, r: RiskParams, reason: string, gasUsd: number) {
  const atrPct = m.signal?.atrPct ?? 0;
  const stopPct = Math.max(r.stopAtr * atrPct, 0.01); // floor 1%: round-trip pool fee alone is 0.6%
  const targetPct = Math.max(r.targetAtr * atrPct, stopPct * 2); // keep >= 1:2 risk/reward
  let qty: number, txHash: string | undefined, gas = gasUsd;
  if (st.live) {
    const res = await executeSwap(pair, pair.quote, pair.base, usd, r.slippageBps);
    qty = res.received; txHash = res.hash; gas = res.gasHsk * (await hskUsd(st));
  } else {
    qty = (await quoteExactIn(testnetClient, TESTNET.quoter, pair.quote, pair.base, usd, pair.fee)).amountOutHuman;
    st.paper.USDT -= usd + gas;
    st.paper.holdings[pair.base.symbol] = (st.paper.holdings[pair.base.symbol] ?? 0) + qty;
  }
  const entry = usd / qty;
  const pos: Position = { id: uid(), pair: pair.id, qty, entryPrice: entry, entryUsd: usd + gas, stop: entry * (1 - stopPct), target: entry * (1 + targetPct), openedAt: now(), mode: st.live ? "LIVE" : "DRY", txHash, reason };
  st.positions.push(pos);
  const t: Trade = { id: uid(), time: now(), pair: pair.id, side: "BUY", qty, price: entry, usd, reason, mode: pos.mode, txHash, gasUsd: gas };
  st.trades.unshift(t);
  log(st, "trade", `${pos.mode} BUY ${qty.toFixed(4)} ${pair.base.symbol} for $${usd.toFixed(2)} @ ${entry.toPrecision(5)} | stop ${pos.stop.toPrecision(5)} (-${(stopPct * 100).toFixed(2)}%) target ${pos.target.toPrecision(5)} (+${(targetPct * 100).toFixed(2)}%) | ${reason}${txHash ? ` | ${TESTNET.explorer}/tx/${txHash}` : ""}`);
}

async function sell(st: AgentState, pos: Position, r: RiskParams, reason: string, gasUsd: number) {
  const pair = PAIRS.find((p) => p.id === pos.pair)!;
  let out: number, txHash: string | undefined, gas = gasUsd;
  if (pos.mode === "LIVE") {
    const res = await executeSwap(pair, pair.base, pair.quote, pos.qty, r.slippageBps);
    out = res.received; txHash = res.hash; gas = res.gasHsk * (await hskUsd(st));
  } else {
    out = (await quoteExactIn(testnetClient, TESTNET.quoter, pair.base, pair.quote, pos.qty, pair.fee)).amountOutHuman;
    st.paper.USDT += out - gas;
    st.paper.holdings[pair.base.symbol] = Math.max(0, (st.paper.holdings[pair.base.symbol] ?? 0) - pos.qty);
  }
  const pnl = out - gas - pos.entryUsd;
  st.realizedPnl += pnl;
  st.daily.realized += pnl;
  st.positions = st.positions.filter((p) => p.id !== pos.id);
  st.trades.unshift({ id: uid(), time: now(), pair: pos.pair, side: "SELL", qty: pos.qty, price: out / pos.qty, usd: out, reason, mode: pos.mode, txHash, pnl, gasUsd: gas });
  log(st, "trade", `${pos.mode} SELL ${pos.qty.toFixed(4)} ${pair.base.symbol} for $${out.toFixed(2)} | PnL ${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)} | ${reason}${txHash ? ` | ${TESTNET.explorer}/tx/${txHash}` : ""}`);
}

async function tick() {
  const s = loadSettings();
  const r = riskParams(s);
  const st = loadState();
  st.tick += 1;
  st.risk = r;
  const today = new Date().toISOString().slice(0, 10);
  if (st.daily.date !== today) st.daily = { date: today, realized: 0 };

  // wallet + mode
  const address = walletAddress();
  st.wallet.address = address;
  if (address) {
    try { st.wallet.balances = await balances(address, [TOKENS.USDT, TOKENS.WHSK, TOKENS.WETH]); } catch (e: any) { log(st, "warn", `balance read failed: ${e.shortMessage ?? e.message}`); }
  }
  st.wallet.gasOk = (st.wallet.balances.HSK ?? 0) >= APP.minGasHsk;
  st.live = !APP.envDryRun && !s.dryRun && !!address && st.wallet.gasOk;
  st.mode = st.live ? "LIVE (HSK testnet)" : APP.envDryRun ? "DRY-RUN (DRY_RUN=true in env)" : s.dryRun ? "DRY-RUN (chat switch)" : !address ? "DRY-RUN (no wallet)" : "DRY-RUN (wallet unfunded)";

  // market data + signals + arbitrage
  const gasHsk = await gasCostHsk(APP.swapGasUnits).catch(() => 0);
  const arbs: AgentState["arbs"] = [];
  const snaps: Record<string, { m: MarketSnapshot; routeQuotes: any[] }> = {};
  for (const pair of PAIRS) snaps[pair.id] = await snapshot(pair, s, r, st);
  for (const pair of PAIRS) st.markets[pair.id] = snaps[pair.id].m;
  const gasUsd = gasHsk * (await hskUsd(st));
  for (const pair of PAIRS) {
    const { m, routeQuotes } = snaps[pair.id];
    arbs.push(...findArbs(m, Math.min(s.positionSizeUsd, r.maxTradeUsd), gasUsd, r, routeQuotes));
    if (m.error) log(st, "warn", `${pair.id}: ${m.error}`);
  }
  st.arbs = arbs;

  // mark open positions at the executable pool exit price
  for (const p of st.positions) {
    const pair = PAIRS.find((x) => x.id === p.pair)!;
    try {
      const q = await quoteExactIn(testnetClient, TESTNET.quoter, pair.base, pair.quote, p.qty, pair.fee);
      p.markPrice = q.amountOutHuman / p.qty;
      p.unrealizedPnl = q.amountOutHuman - gasUsd - p.entryUsd;
    } catch {}
  }

  const safe = async (fn: () => Promise<void>, what: string) => { try { await fn(); } catch (e: any) { log(st, "error", `${what} failed: ${e.shortMessage ?? e.message}`); } };

  // queued manual closes + kill switch
  const manualBuys: { pair: string; usd: number; reason: string }[] = [];
  for (const c of drainQueue()) {
    if (c.type === "BUY") { manualBuys.push({ pair: c.pair, usd: c.usd ?? s.positionSizeUsd, reason: c.reason }); continue; }
    for (const p of [...st.positions]) if (c.pair === "ALL" || c.pair === p.pair) await safe(() => sell(st, p, r, c.reason, gasUsd), `close ${p.pair}`);
  }
  if (s.killSwitch) for (const p of [...st.positions]) await safe(() => sell(st, p, r, "kill switch", gasUsd), `kill close ${p.pair}`);

  // exits: stop-loss / take-profit / signal flip (never blocked by the entry gate)
  for (const p of [...st.positions]) {
    const m = st.markets[p.pair];
    if (p.markPrice === undefined) continue;
    if (p.markPrice <= p.stop) await safe(() => sell(st, p, r, `STOP-LOSS hit (${p.markPrice!.toPrecision(5)} <= ${p.stop.toPrecision(5)})`, gasUsd), "stop-loss");
    else if (p.markPrice >= p.target) await safe(() => sell(st, p, r, `TAKE-PROFIT hit (${p.markPrice!.toPrecision(5)} >= ${p.target.toPrecision(5)})`, gasUsd), "take-profit");
    else if (s.strategies.signals && m?.signal?.side === "SHORT") await safe(() => sell(st, p, r, "signal flipped SHORT (spot: exit to USDT)", gasUsd), "signal exit");
    else if (s.strategies.arbitrage && st.arbs.some((a) => a.pair === p.pair && a.kind === "DEX_RICH_VS_REF" && a.actionable)) await safe(() => sell(st, p, r, "arbitrage: DEX price rich vs reference", gasUsd), "arb exit");
  }

  // entries
  const gate = entryGate(st, s, r);
  st.riskStatus = { haltedReason: gate, tradesLastHour: tradesLastHour(st), exposureUsd: exposureUsd(st), dailyPnl: dailyPnl(st) };
  if (gate) { log(st, "info", `no new entries: ${gate}`); for (const b of manualBuys) log(st, "warn", `manual buy ${b.pair} rejected: ${gate}`); }
  else {
    for (const pair of PAIRS.filter((p) => s.targets.includes(p.id) || manualBuys.some((b) => b.pair === p.id))) {
      const m = st.markets[pair.id];
      if (!m?.testnetPrice || m.dexBuyPrice === null) continue;
      if (tradesLastHour(st) >= r.maxTradesPerHour) break;
      const manual = manualBuys.find((b) => b.pair === pair.id);
      const arb = s.strategies.arbitrage ? st.arbs.find((a) => a.pair === pair.id && a.kind === "DEX_CHEAP_VS_REF" && a.actionable) : undefined;
      const sig = s.strategies.signals && m.signal?.side === "LONG" && !st.positions.some((p) => p.pair === pair.id) ? m.signal : undefined;
      if (!arb && !sig && !manual) continue;
      const dev = Math.abs(m.poolRefDeviationPct ?? 0);
      if (dev > r.maxPoolRefDeviationPct) { log(st, "warn", `${pair.id}: entry blocked, pool ${dev.toFixed(1)}% away from reference (cap ${r.maxPoolRefDeviationPct}%)`); continue; }
      if ((m.priceImpactPct ?? 99) > r.maxPriceImpactPct + pair.fee / 1e4) { log(st, "warn", `${pair.id}: entry blocked, price impact ${m.priceImpactPct?.toFixed(2)}% > ${r.maxPriceImpactPct}% + fee`); continue; }
      const cash = st.live ? st.wallet.balances.USDT ?? 0 : st.paper.USDT;
      const sized = sizeTrade(st, s, r, pair.id, manual?.usd ?? s.positionSizeUsd, cash);
      if ("reject" in sized) { log(st, "warn", `${pair.id}: ${sized.reject}`); continue; }
      const reason = manual ? manual.reason : arb ? `arbitrage: DEX ${arb.grossEdgePct.toFixed(2)}% below ref, net ${arb.netEdgePct.toFixed(2)}%` : `signal LONG ${sig!.confidence}%: ${sig!.reasons.slice(0, 3).join(", ")}`;
      await safe(() => buy(st, pair, sized.usd, m, r, reason, gasUsd), `buy ${pair.id}`);
    }
  }

  // equity curve
  const posVal = st.positions.reduce((a, p) => a + (p.markPrice ?? p.entryPrice) * p.qty, 0);
  const eq = st.live ? (st.wallet.balances.USDT ?? 0) + posVal : st.paper.USDT + st.positions.filter((p) => p.mode === "DRY").reduce((a, p) => a + (p.markPrice ?? p.entryPrice) * p.qty, 0);
  st.equity.push({ t: now(), v: Math.round(eq * 100) / 100 });
  st.equity = st.equity.slice(-500);
  st.trades = st.trades.slice(0, 500);
  st.heartbeat = now();

  const summary = PAIRS.map((p) => { const m = st.markets[p.id]; return `${p.id} pool ${m?.testnetPrice?.toPrecision(5) ?? "?"} | HSKSwap main ${m?.mainnetPrice?.toPrecision(5) ?? "?"} | ref ${m?.refPrice ?? "?"} | ${m?.signal?.side ?? "?"}`; }).join("  ||  ");
  log(st, "info", `tick ${st.tick} [${st.mode}] block ${st.markets["WHSK/USDT"]?.block ?? "?"} :: ${summary} :: arbs ${st.arbs.filter((a) => a.actionable).length} actionable / ${st.arbs.length}`);
  saveState(st);
  return s.intervalSec;
}

async function main() {
  console.log(`HSK AI Agent | testnet ${TESTNET.rpc} (chain ${TESTNET.chainId}) | mainnet read-only ${MAINNET.rpc} | router ${TESTNET.router}`);
  console.log(`Wallet: ${walletAddress() ?? "none (run npm run wallet:new)"} | DRY_RUN env: ${APP.envDryRun}`);
  for (;;) {
    let wait = 30;
    try { wait = await tick(); } catch (e: any) { console.error("tick failed:", e?.shortMessage ?? e?.message ?? e); }
    if (ONCE) break;
    await new Promise((res) => setTimeout(res, wait * 1000));
  }
}
main();
