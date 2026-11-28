// Conversational control. Rule-based parser (always on) + optional LLM that rewrites free text
// into one of these commands when OPENAI_API_KEY is set.
import { APP, PAIRS, TESTNET } from "./config";
import { RISK_PRESETS, riskParams, dailyPnl, exposureUsd } from "./risk";
import { enqueue, loadSettings, loadState, saveSettings } from "./store";
import type { RiskLevel, Settings } from "./types";

export const HELP = [
  "status | positions | pnl | signals | arb | wallet | settings",
  "set risk low|medium|high",
  "set size 40            (USDT per trade)",
  "set frequency 1m       (also: every 30s, trade every 5 minutes)",
  "trade only WHSK/USDT   | trade all | add WETH | remove WETH",
  "set stop 2 atr | set target 4 atr | set daily loss 15 | set max trades 3 | set slippage 0.5%",
  "arbitrage on|off | signals on|off",
  "buy $20 of WHSK | pause | resume | close all | close WHSK",
  "kill (emergency stop + close everything) | reset kill",
  "go live | dry run",
].join("\n");

const usd = (n: number) => `${n >= 0 ? "+" : "-"}$${Math.abs(n).toFixed(2)}`;

function resolvePair(text: string): string | null {
  const t = text.toUpperCase();
  for (const p of PAIRS) {
    const base = p.base.symbol; // WHSK
    const plain = base.replace(/^W/, ""); // HSK
    if (t.includes(p.id) || new RegExp(`\\b(${base}|${plain})\\b`).test(t)) return p.id;
  }
  return null;
}

function pairsIn(text: string): string[] {
  const t = text.toUpperCase();
  return PAIRS.filter((p) => new RegExp(`\\b(${p.base.symbol}|${p.base.symbol.replace(/^W/, "")})\\b`).test(t)).map((p) => p.id);
}

function parseInterval(t: string): number | null {
  const m = t.match(/(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds?|m|min|mins|minutes?|h|hr|hrs|hours?)\b/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const u = m[2][0];
  return Math.round(u === "s" ? n : u === "m" ? n * 60 : n * 3600);
}

export function runCommand(input: string): { reply: string; matched: boolean } {
  const t = input.trim().toLowerCase();
  const s = loadSettings();
  const st = loadState();
  const r = riskParams(s);
  const save = (patch: Partial<Settings>, reply: string) => { saveSettings({ ...s, ...patch }); return { reply, matched: true }; };

  if (!t || /^(help|\?|commands)$/.test(t)) return { reply: HELP, matched: true };

  if (/\b(positions?|holdings|open trades)\b/.test(t) && !/size/.test(t)) {
    if (!st.positions.length) return { reply: `No open positions. Cash: ${st.live ? "on-chain" : "$" + st.paper.USDT.toFixed(2) + " paper USDT"}.`, matched: true };
    return { matched: true, reply: st.positions.map((p) =>
      `${p.pair} ${p.mode}: ${p.qty.toFixed(4)} @ ${p.entryPrice.toPrecision(5)} (cost $${p.entryUsd.toFixed(2)}) mark ${p.markPrice?.toPrecision(5) ?? "?"} uPnL ${usd(p.unrealizedPnl ?? 0)} | stop ${p.stop.toPrecision(5)} target ${p.target.toPrecision(5)}`).join("\n") };
  }
  if (/\b(pnl|p&l|profit|loss|performance)\b/.test(t) && !/daily loss/.test(t)) {
    const unreal = st.positions.reduce((a, p) => a + (p.unrealizedPnl ?? 0), 0);
    const closed = st.trades.filter((x) => x.side === "SELL" && x.pnl !== undefined);
    const wins = closed.filter((x) => (x.pnl ?? 0) > 0).length;
    return { matched: true, reply: `Realized ${usd(st.realizedPnl)} | Unrealized ${usd(unreal)} | Today ${usd(dailyPnl(st))} (limit -$${r.dailyLossLimitUsd})\nClosed trades: ${closed.length}, win rate ${closed.length ? Math.round((wins / closed.length) * 100) : 0}% | Exposure $${exposureUsd(st).toFixed(2)}` };
  }
  if (/\b(signals?|indicators?)\b/.test(t) && !/signals (on|off)/.test(t)) {
    const lines = Object.values(st.markets).map((m) => m.signal ? `${m.pair}: ${m.signal.side}${m.signal.confidence ? ` (${m.signal.confidence}%)` : ""} RSI ${m.signal.rsi.toFixed(1)} | ${m.signal.reasons[0]}` : `${m.pair}: no signal yet`);
    return { reply: lines.join("\n") || "No market data yet. Is the agent running (npm run agent)?", matched: true };
  }
  if (/\b(arb|arbitrage|spread|opportunit)/.test(t) && !/(arbitrage) (on|off)/.test(t)) {
    if (!st.arbs.length) return { reply: "No spreads detected in the last tick.", matched: true };
    return { matched: true, reply: st.arbs.map((a) => `${a.pair} ${a.kind} ${a.direction}: gross ${a.grossEdgePct.toFixed(2)}% net ${a.netEdgePct.toFixed(2)}% ${a.actionable ? "ACTIONABLE" : "not actionable"} | ${a.note}`).join("\n") };
  }
  if (/\bwallet|balance|address\b/.test(t)) {
    const w = st.wallet;
    return { matched: true, reply: w.address ? `Burner ${w.address} on ${TESTNET.name}\nBalances: ${Object.entries(w.balances).map(([k, v]) => `${k} ${v.toFixed(4)}`).join(", ") || "unknown"}\nGas OK: ${w.gasOk ? "yes" : `no, get test HSK at ${TESTNET.faucet}`}` : "No PRIVATE_KEY configured. Run npm run wallet:new." };
  }
  if (/\b(status|state|health)\b/.test(t)) {
    const hb = st.heartbeat ? Math.round((Date.now() - Date.parse(st.heartbeat)) / 1000) : null;
    return { matched: true, reply: `Agent: ${hb === null ? "never ran" : hb > s.intervalSec * 3 ? `STALE (last tick ${hb}s ago, start npm run agent)` : `running, last tick ${hb}s ago`} | Mode: ${st.mode}\nRisk: ${s.riskLevel} | size $${s.positionSizeUsd} | every ${s.intervalSec}s | targets ${s.targets.join(", ")}\nPaused: ${s.paused} | Kill switch: ${s.killSwitch} | Halt: ${st.riskStatus.haltedReason ?? "none"}` };
  }
  if (/\bsettings|config|limits\b/.test(t)) {
    return { matched: true, reply: `Risk ${s.riskLevel}: max trade $${r.maxTradeUsd}, max/pair $${r.maxPositionUsd}, total $${r.maxTotalExposureUsd}, stop ${r.stopAtr} ATR, target ${r.targetAtr} ATR, ${r.maxTradesPerHour} entries/h, daily loss $${r.dailyLossLimitUsd}, slippage ${r.slippageBps / 100}%, max impact ${r.maxPriceImpactPct}%, min confidence ${r.minConfidence}%, pool/ref sanity ${r.maxPoolRefDeviationPct}%\nStrategies: signals ${s.strategies.signals ? "on" : "off"}, arbitrage ${s.strategies.arbitrage ? "on" : "off"}` };
  }

  // ---- mutations
  const risk = t.match(/risk\s*(?:to|=|level)?\s*(low|med|medium|high|conservative|aggressive|moderate)/) || t.match(/\b(conservative|aggressive)\b/);
  if (risk) {
    const map: Record<string, RiskLevel> = { low: "low", conservative: "low", med: "medium", medium: "medium", moderate: "medium", high: "high", aggressive: "high" };
    const lvl = map[risk[1]];
    const p = RISK_PRESETS[lvl];
    return save({ riskLevel: lvl, overrides: {} }, `Risk set to ${lvl.toUpperCase()}: max trade $${p.maxTradeUsd}, stop ${p.stopAtr} ATR / target ${p.targetAtr} ATR, ${p.maxTradesPerHour} entries/h, daily loss limit $${p.dailyLossLimitUsd}, slippage ${p.slippageBps / 100}%. Custom overrides cleared.`);
  }
  const size = t.match(/(?:size|amount|position size|trade size)\D*(\d+(?:\.\d+)?)/) || t.match(/\$\s*(\d+(?:\.\d+)?)\s*(?:per trade|a trade|each)/);
  if (size) {
    const n = parseFloat(size[1]);
    if (!(n >= 1 && n <= 10000)) return { reply: "Size must be between 1 and 10000 USDT.", matched: true };
    return save({ positionSizeUsd: n }, `Position size set to $${n} per trade${n > r.maxTradeUsd ? ` (note: ${s.riskLevel} risk caps a single trade at $${r.maxTradeUsd})` : ""}.`);
  }
  if (/(frequency|interval|every|poll|check)/.test(t)) {
    const sec = parseInterval(t);
    if (sec) {
      if (sec < 10 || sec > 86400) return { reply: "Frequency must be between 10s and 24h.", matched: true };
      return save({ intervalSec: sec }, `Agent will run every ${sec >= 60 ? `${(sec / 60).toFixed(sec % 60 ? 1 : 0)} min` : `${sec}s`}.`);
    }
  }
  const ovr = (key: keyof Settings["overrides"], label: string, re: RegExp, scale = 1) => {
    const m = t.match(re);
    if (!m) return null;
    const v = parseFloat(m[1]) * scale;
    return save({ overrides: { ...s.overrides, [key]: v } }, `${label} set to ${m[1]}${re.source.includes("%") ? "%" : ""}.`);
  };
  const o = ovr("stopAtr", "Stop-loss (ATR multiple)", /stop(?:-| )?(?:loss)?\D*(\d+(?:\.\d+)?)\s*(?:x\s*)?atr/) ||
    ovr("targetAtr", "Take-profit (ATR multiple)", /(?:target|take(?:-| )?profit|tp)\D*(\d+(?:\.\d+)?)\s*(?:x\s*)?atr/) ||
    ovr("dailyLossLimitUsd", "Daily loss limit ($)", /daily loss(?: limit)?\D*(\d+(?:\.\d+)?)/) ||
    ovr("maxTradesPerHour", "Max entries per hour", /max trades?\D*(\d+)/) ||
    ovr("slippageBps", "Slippage", /slippage\D*(\d+(?:\.\d+)?)\s*%/, 100);
  if (o) return o;

  if (/(arbitrage|arb) (on|off)/.test(t)) { const on = /on/.test(t.split(/arb(?:itrage)?/)[1]); return save({ strategies: { ...s.strategies, arbitrage: on } }, `Arbitrage strategy ${on ? "ON" : "OFF"}.`); }
  if (/signals? (on|off)/.test(t)) { const on = /\bon\b/.test(t); return save({ strategies: { ...s.strategies, signals: on } }, `Signal strategy ${on ? "ON" : "OFF"}.`); }

  if (/\b(trade all|all pairs|all assets|everything)\b/.test(t)) return save({ targets: PAIRS.map((p) => p.id) }, `Now trading all pairs: ${PAIRS.map((p) => p.id).join(", ")}.`);
  if (/\b(only|just|target|focus)\b/.test(t)) {
    const ids = pairsIn(t);
    if (!ids.length) return { reply: `Unknown asset. Available: ${PAIRS.map((p) => p.id).join(", ")}`, matched: true };
    return save({ targets: ids }, `Target assets: ${ids.join(", ")}. Other pairs are monitored but not traded.`);
  }
  if (/^(add|include)\b/.test(t)) { const p = resolvePair(t); if (p) return save({ targets: Array.from(new Set([...s.targets, p])) }, `Added ${p}. Targets: ${Array.from(new Set([...s.targets, p])).join(", ")}`); }
  if (/^(remove|exclude|drop)\b/.test(t)) { const p = resolvePair(t); if (p) return save({ targets: s.targets.filter((x) => x !== p) }, `Removed ${p}. Targets: ${s.targets.filter((x) => x !== p).join(", ") || "none (monitor only)"}`); }

  if (/^(kill|emergency|panic|stop everything)/.test(t) || /kill switch on/.test(t)) {
    enqueue({ type: "CLOSE", pair: "ALL", reason: "kill switch" });
    return save({ killSwitch: true, paused: true }, "KILL SWITCH ON. Agent halted, all positions queued to close at the next tick. Use 'reset kill' to re-arm.");
  }
  if (/(reset|clear|disable) kill|kill switch off/.test(t)) return save({ killSwitch: false }, "Kill switch cleared. Agent still paused; say 'resume' to trade again.");
  if (/^(pause|stop|halt|hold)\b/.test(t)) return save({ paused: true }, "Paused. Open positions keep their stop-loss/take-profit protection; no new entries.");
  if (/^(resume|start|unpause|continue)\b/.test(t)) {
    if (s.killSwitch) return { reply: "Kill switch is ON. Say 'reset kill' first.", matched: true };
    return save({ paused: false }, "Resumed. The agent will look for entries on the next tick.");
  }
  if (/^buy\b/.test(t)) {
    const p = resolvePair(t);
    const amt = t.match(/\$?\s*(\d+(?:\.\d+)?)/);
    if (!p) return { reply: "Buy which asset? e.g. 'buy $20 of WHSK'.", matched: true };
    const usdAmt = amt ? parseFloat(amt[1]) : s.positionSizeUsd;
    enqueue({ type: "BUY", pair: p, usd: usdAmt, reason: "manual buy (chat)" });
    return { reply: `Queued BUY of $${usdAmt} ${p}. It still goes through every risk check (kill switch, caps, slippage, price impact, pool sanity) on the next tick.`, matched: true };
  }
  if (/^close\b/.test(t)) {
    const p = /\ball\b/.test(t) ? "ALL" : resolvePair(t);
    if (!p) return { reply: "Close which pair? e.g. 'close WHSK' or 'close all'.", matched: true };
    enqueue({ type: "CLOSE", pair: p, reason: "manual close (chat)" });
    return { reply: `Queued close of ${p === "ALL" ? "all positions" : p}. Executes on the next agent tick.`, matched: true };
  }
  if (/go live|live mode|dry.?run off/.test(t)) {
    const notes = [];
    if (APP.envDryRun) notes.push("DRY_RUN=true in .env.local (set DRY_RUN=false and restart the agent)");
    if (!st.wallet.address) notes.push("no PRIVATE_KEY configured");
    else if (!st.wallet.gasOk) notes.push(`burner ${st.wallet.address} has no test HSK for gas (faucet: ${TESTNET.faucet})`);
    saveSettings({ ...s, dryRun: false });
    return { matched: true, reply: notes.length ? `Chat live switch ON, but the agent stays in dry-run until: ${notes.join("; ")}. Testnet only, never mainnet.` : "LIVE on HSK testnet. Real testnet swaps will be sent through SwapRouter02." };
  }
  if (/dry.?run|paper|simulat/.test(t)) return save({ dryRun: true }, "Dry-run ON. Trades are simulated with live QuoterV2 quotes; nothing is sent on-chain.");

  return { reply: `I didn't catch that. Try:\n${HELP}`, matched: false };
}

/** Optional LLM layer: turns free text into one rule command. Works without any key. */
export async function chat(input: string): Promise<{ reply: string; via: "rules" | "llm" }> {
  const first = runCommand(input);
  if (first.matched || !APP.openaiKey) return { reply: first.reply, via: "rules" };
  try {
    const st = loadState();
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${APP.openaiKey}` },
      body: JSON.stringify({
        model: APP.openaiModel, temperature: 0,
        messages: [
          { role: "system", content: `You control a DEX trading agent. Map the user's message to exactly ONE command from this grammar and output only the command, or output "ANSWER: <short answer>" for questions using this state JSON: ${JSON.stringify({ mode: st.mode, positions: st.positions, realizedPnl: st.realizedPnl, markets: Object.fromEntries(Object.entries(st.markets).map(([k, m]) => [k, { price: m.testnetPrice, ref: m.refPrice, signal: m.signal?.side }])) }).slice(0, 3000)}\nGrammar:\n${HELP}` },
          { role: "user", content: input },
        ],
      }),
    });
    const j = await res.json();
    const out: string = j?.choices?.[0]?.message?.content?.trim() ?? "";
    if (out.startsWith("ANSWER:")) return { reply: out.slice(7).trim(), via: "llm" };
    const second = runCommand(out);
    return { reply: second.matched ? `(${out}) ${second.reply}` : first.reply, via: "llm" };
  } catch {
    return { reply: first.reply, via: "rules" };
  }
}
