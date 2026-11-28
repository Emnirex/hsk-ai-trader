"use client";

import { useEffect, useRef, useState } from "react";
import type { AgentState, RiskParams, Settings } from "../lib/types";
import { AgentWalletCard, FundAgentPanel, ManualSwapPanel, WalletBar, YourWalletCard, useWallet, type ClientCfg } from "./components/WalletUi";

type Api = {
  state: AgentState; settings: Settings; risk: RiskParams; agentAlive: boolean; heartbeatAgeSec: number | null;
  config: ClientCfg & {
    envDryRun: boolean; llm: boolean;
    mainnet: { explorer: string; router: string; quoter: string; factory: string };
  };
};
type Msg = { from: "you" | "agent"; text: string };

const fmt = (v: number | null | undefined, d = 5) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : v >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 2 }) : v.toPrecision(d));
const money = (v: number) => `${v >= 0 ? "+" : "-"}$${Math.abs(v).toFixed(2)}`;
const pnlCls = (v: number) => (v > 0 ? "text-emerald-400" : v < 0 ? "text-rose-400" : "text-slate-200");
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export default function Home() {
  const [data, setData] = useState<Api | null>(null);
  const [err, setErr] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([{ from: "agent", text: "Hi, I'm your HSKSwap agent. Try: status, positions, pnl, set risk low, set size 40, trade every 1m, only trade WHSK, pause, kill." }]);
  const [input, setInput] = useState("");
  const chatEnd = useRef<HTMLDivElement>(null);
  const walletCfg = data?.config;
  const wallet = useWallet({
    rpc: walletCfg?.testnet.rpc ?? "https://testnet.hsk.xyz",
    explorer: walletCfg?.testnet.explorer ?? "https://testnet-explorer.hskchain.net",
    tokens: walletCfg?.tokens ?? [],
  });

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try { const r = await fetch("/api/state", { cache: "no-store" }); const j = await r.json(); if (alive) { setData(j); setErr(""); } }
      catch { if (alive) setErr("Cannot reach /api/state"); }
    };
    load();
    const id = setInterval(load, 3000);
    return () => { alive = false; clearInterval(id); };
  }, []);
  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  const send = async (text: string) => {
    if (!text.trim()) return;
    setMsgs((m) => [...m, { from: "you", text }]);
    setInput("");
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: text }) });
      const j = await r.json();
      setMsgs((m) => [...m, { from: "agent", text: j.reply + (j.via === "llm" ? "  · via LLM" : "") }]);
    } catch { setMsgs((m) => [...m, { from: "agent", text: "Chat request failed." }]); }
  };

  if (!data) return <main className="min-h-screen p-8 text-slate-400">{err || "Loading agent state…"}</main>;
  const { state: st, settings: s, risk: r, config: cfg } = data;
  const unreal = st.positions.reduce((a, p) => a + (p.unrealizedPnl ?? 0), 0);
  const equity = st.equity[st.equity.length - 1]?.v ?? 0;
  const ex = cfg.testnet.explorer;

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-6 text-slate-100 sm:px-6">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold"><span className="text-cyan-400">HSK</span> AI Agent</h1>
            <p className="text-sm text-slate-400">Autonomous HSKSwap trading agent · HSK Chain testnet (133) execution · HSKSwap mainnet (177) read-only signals</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className={`rounded-full px-3 py-1 font-semibold ${st.live ? "bg-rose-500/20 text-rose-300" : "bg-cyan-500/15 text-cyan-300"}`}>{st.mode}</span>
            <span className={`rounded-full px-3 py-1 ${data.agentAlive ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"}`}>
              {data.agentAlive ? `Agent running · tick ${st.tick} · ${Math.round(data.heartbeatAgeSec ?? 0)}s ago` : "Agent not running: npm run agent"}
            </span>
            {s.killSwitch && <span className="rounded-full bg-rose-600 px-3 py-1 font-bold">KILL SWITCH</span>}
            {s.paused && !s.killSwitch && <span className="rounded-full bg-amber-600/30 px-3 py-1 text-amber-200">PAUSED</span>}
            <WalletBar cfg={cfg} wallet={wallet} />
          </div>
        </header>

        <section className="mb-6 grid gap-6 lg:grid-cols-2">
          <AgentWalletCard address={st.wallet.address} explorer={ex} faucet={cfg.testnet.faucet} balances={st.wallet.balances} gasOk={st.wallet.gasOk} />
          <YourWalletCard wallet={wallet} explorer={ex} />
        </section>
        <section className="mb-6 grid gap-6 lg:grid-cols-2">
          <ManualSwapPanel cfg={cfg} wallet={wallet} slippageDefault={(r.slippageBps || 100) / 100} onTraded={() => fetch("/api/state", { cache: "no-store" }).then((res) => res.json()).then(setData).catch(() => {})} />
          <FundAgentPanel cfg={cfg} wallet={wallet} agentAddress={st.wallet.address} />
        </section>

        <section className="mb-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Kpi label={st.live ? "Equity (USDT + positions)" : "Paper equity"} value={`$${equity.toFixed(2)}`} />
          <Kpi label="Realized PnL" value={money(st.realizedPnl)} cls={pnlCls(st.realizedPnl)} />
          <Kpi label="Unrealized PnL" value={money(unreal)} cls={pnlCls(unreal)} />
          <Kpi label={`Today (limit -$${r.dailyLossLimitUsd})`} value={money(st.riskStatus.dailyPnl)} cls={pnlCls(st.riskStatus.dailyPnl)} />
          <Kpi label={`Exposure (cap $${r.maxTotalExposureUsd})`} value={`$${st.riskStatus.exposureUsd.toFixed(2)}`} />
          <Kpi label={`Entries last hour (max ${r.maxTradesPerHour})`} value={String(st.riskStatus.tradesLastHour)} />
        </section>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card title="Markets · onchain vs reference">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 text-slate-400"><tr>
                    <th className="py-2 pr-3">Pair</th><th className="pr-3">Testnet pool</th><th className="pr-3">HSKSwap mainnet</th><th className="pr-3">Reference</th>
                    <th className="pr-3">Pool vs ref</th><th className="pr-3">Impact (${Math.min(s.positionSizeUsd, r.maxTradeUsd)})</th><th>Signal</th></tr></thead>
                  <tbody>
                    {Object.values(st.markets).map((m) => (
                      <tr key={m.pair} className="border-b border-slate-800/60">
                        <td className="py-2 pr-3 font-semibold">{m.pair}{s.targets.includes(m.pair) ? "" : <span className="ml-1 text-xs text-slate-500">(monitor)</span>}</td>
                        <td className="pr-3">{fmt(m.testnetPrice)}<div className="text-xs text-slate-500">blk {m.block}</div></td>
                        <td className="pr-3">{fmt(m.mainnetPrice)}</td>
                        <td className="pr-3">{fmt(m.refPrice)}<div className="text-xs text-slate-500">{m.refSource}</div></td>
                        <td className={`pr-3 ${Math.abs(m.poolRefDeviationPct ?? 0) > r.maxPoolRefDeviationPct ? "text-amber-300" : ""}`}>{m.poolRefDeviationPct?.toFixed(2) ?? "—"}%</td>
                        <td className="pr-3">{m.priceImpactPct?.toFixed(2) ?? "—"}%</td>
                        <td><SignalBadge side={m.signal?.side} conf={m.signal?.confidence ?? null} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card title="Signals · EMA20/50 · RSI14 · MACD · Bollinger · ATR · volume · multi-timeframe">
              <div className="grid gap-4 md:grid-cols-2">
                {Object.values(st.markets).map((m) => m.signal && (
                  <div key={m.pair} className="rounded-lg bg-slate-950 p-4">
                    <div className="mb-2 flex items-center justify-between"><span className="font-semibold">{m.pair}</span><SignalBadge side={m.signal.side} conf={m.signal.confidence} /></div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <Mini l="RSI" v={m.signal.rsi.toFixed(1)} /><Mini l="EMA20" v={fmt(m.signal.ema20)} /><Mini l="EMA50" v={fmt(m.signal.ema50)} />
                      <Mini l="MACD hist" v={m.signal.macdHist.toExponential(2)} /><Mini l="ATR" v={`${(m.signal.atrPct * 100).toFixed(2)}%`} /><Mini l="Score" v={`${m.signal.bullScore}↑ / ${m.signal.bearScore}↓`} />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1">
                      {["5m", "15m", "1h", "4h", "1d"].map((tf) => (
                        <span key={tf} className={`rounded px-2 py-0.5 text-xs ${m.signal!.trends[tf] === "Bullish" ? "bg-emerald-500/15 text-emerald-300" : m.signal!.trends[tf] === "Bearish" ? "bg-rose-500/15 text-rose-300" : "bg-slate-800 text-slate-300"}`}>{tf} {m.signal!.trends[tf] ?? "…"}</span>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-slate-400">{m.signal.reasons.join(" · ")}</p>
                  </div>
                ))}
              </div>
            </Card>

            <Card title="Arbitrage & spread scanner">
              {st.arbs.length === 0 ? <p className="text-sm text-slate-400">No spreads this tick.</p> : (
                <div className="overflow-x-auto"><table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 text-slate-400"><tr><th className="py-2 pr-3">Pair</th><th className="pr-3">Type</th><th className="pr-3">Gross</th><th className="pr-3">Costs</th><th className="pr-3">Net</th><th>Detail</th></tr></thead>
                  <tbody>{st.arbs.map((a, i) => (
                    <tr key={i} className="border-b border-slate-800/60 align-top">
                      <td className="py-2 pr-3">{a.pair}</td>
                      <td className="pr-3 text-xs">{a.kind.replaceAll("_", " ")}<div className={a.actionable ? "text-emerald-400" : "text-slate-500"}>{a.actionable ? "ACTIONABLE" : a.direction}</div></td>
                      <td className="pr-3">{a.grossEdgePct.toFixed(2)}%</td><td className="pr-3">{a.costPct.toFixed(2)}%</td>
                      <td className={`pr-3 ${pnlCls(a.netEdgePct)}`}>{a.netEdgePct.toFixed(2)}%</td>
                      <td className="text-xs text-slate-400">{a.note}</td>
                    </tr>))}</tbody>
                </table></div>
              )}
              <p className="mt-3 text-xs text-slate-500">Costs = gas for one swap + 0.10% hypothetical CEX hedge fee + {r.arbBufferPct}% buffer. Pool fee and price impact are already inside the QuoterV2 prices.</p>
            </Card>

            <Card title="Open positions">
              {st.positions.length === 0 ? <p className="text-sm text-slate-400">No open positions.</p> : (
                <div className="overflow-x-auto"><table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 text-slate-400"><tr><th className="py-2 pr-3">Pair</th><th className="pr-3">Mode</th><th className="pr-3">Qty</th><th className="pr-3">Entry</th><th className="pr-3">Mark</th><th className="pr-3">Stop</th><th className="pr-3">Target</th><th>uPnL</th></tr></thead>
                  <tbody>{st.positions.map((p) => (
                    <tr key={p.id} className="border-b border-slate-800/60">
                      <td className="py-2 pr-3">{p.pair}</td><td className="pr-3 text-xs">{p.mode}</td><td className="pr-3">{p.qty.toFixed(4)}</td><td className="pr-3">{fmt(p.entryPrice)}</td>
                      <td className="pr-3">{fmt(p.markPrice)}</td><td className="pr-3 text-rose-300">{fmt(p.stop)}</td><td className="pr-3 text-emerald-300">{fmt(p.target)}</td>
                      <td className={pnlCls(p.unrealizedPnl ?? 0)}>{money(p.unrealizedPnl ?? 0)}</td>
                    </tr>))}</tbody>
                </table></div>
              )}
            </Card>

            <Card title="Trade log">
              {st.trades.length === 0 ? <p className="text-sm text-slate-400">No trades yet.</p> : (
                <div className="max-h-80 overflow-auto"><table className="w-full text-left text-sm">
                  <thead className="sticky top-0 border-b border-slate-800 bg-slate-900 text-slate-400"><tr><th className="py-2 pr-3">Time</th><th className="pr-3">Pair</th><th className="pr-3">Side</th><th className="pr-3">Qty</th><th className="pr-3">Price</th><th className="pr-3">USDT</th><th className="pr-3">PnL</th><th>Reason</th></tr></thead>
                  <tbody>{st.trades.map((t) => (
                    <tr key={t.id} className="border-b border-slate-800/60 align-top">
                      <td className="py-2 pr-3 text-xs">{new Date(t.time).toLocaleTimeString()}</td><td className="pr-3">{t.pair}</td>
                      <td className={`pr-3 font-semibold ${t.side === "BUY" ? "text-emerald-400" : "text-rose-400"}`}>{t.side}<div className="text-xs font-normal text-slate-500">{t.mode}</div></td>
                      <td className="pr-3">{t.qty.toFixed(4)}</td><td className="pr-3">{fmt(t.price)}</td><td className="pr-3">${t.usd.toFixed(2)}</td>
                      <td className={`pr-3 ${pnlCls(t.pnl ?? 0)}`}>{t.pnl === undefined ? "—" : money(t.pnl)}</td>
                      <td className="text-xs text-slate-400">{t.reason}{t.txHash && <> · <a className="text-cyan-400 underline" href={`${ex}/tx/${t.txHash}`} target="_blank">tx</a></>}</td>
                    </tr>))}</tbody>
                </table></div>
              )}
            </Card>

            <Card title="Agent log">
              <div className="max-h-72 overflow-auto font-mono text-xs">
                {st.logs.map((l, i) => (
                  <div key={i} className={l.level === "error" ? "text-rose-400" : l.level === "warn" ? "text-amber-300" : l.level === "trade" ? "text-cyan-300" : "text-slate-400"}>
                    {new Date(l.time).toLocaleTimeString()} {l.msg}
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="space-y-6">
            <Card title="Talk to the agent">
              <div className="mb-3 h-96 space-y-2 overflow-y-auto rounded-lg bg-slate-950 p-3 text-sm">
                {msgs.map((m, i) => (
                  <div key={i} className={m.from === "you" ? "text-right" : ""}>
                    <span className={`inline-block whitespace-pre-wrap rounded-lg px-3 py-2 text-left ${m.from === "you" ? "bg-cyan-500 text-slate-950" : "bg-slate-800 text-slate-100"}`}>{m.text}</span>
                  </div>
                ))}
                <div ref={chatEnd} />
              </div>
              <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex gap-2">
                <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="e.g. set risk low" className="flex-1 rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm" />
                <button className="rounded-lg bg-cyan-500 px-4 font-bold text-slate-950 hover:bg-cyan-400">Send</button>
              </form>
              <div className="mt-3 flex flex-wrap gap-2">
                {["status", "positions", "pnl", "signals", "arb", "wallet", "set risk low", "set risk high", "pause", "resume", "close all", "kill", "reset kill"].map((c) => (
                  <button key={c} onClick={() => send(c)} className={`rounded-full border px-3 py-1 text-xs ${c === "kill" ? "border-rose-600 text-rose-300" : "border-slate-700 text-slate-300 hover:border-cyan-500"}`}>{c}</button>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">Parser: rule-based{cfg.llm ? " + LLM fallback (OPENAI_API_KEY set)" : " (set OPENAI_API_KEY for free-text understanding)"}</p>
            </Card>

            <Card title="Agent settings">
              <div className="grid grid-cols-2 gap-2 text-sm">
                <Mini l="Risk appetite" v={s.riskLevel.toUpperCase()} /><Mini l="Size / trade" v={`$${s.positionSizeUsd}`} />
                <Mini l="Frequency" v={`${s.intervalSec}s`} /><Mini l="Targets" v={s.targets.join(", ") || "none"} />
                <Mini l="Stop / target" v={`${r.stopAtr} / ${r.targetAtr} ATR`} /><Mini l="Slippage" v={`${r.slippageBps / 100}%`} />
                <Mini l="Max trade / pair" v={`$${r.maxTradeUsd} / $${r.maxPositionUsd}`} /><Mini l="Min confidence" v={`${r.minConfidence}%`} />
                <Mini l="Strategies" v={`${s.strategies.signals ? "signals " : ""}${s.strategies.arbitrage ? "arb" : ""}`} /><Mini l="Pool/ref sanity" v={`${r.maxPoolRefDeviationPct}%`} />
              </div>
              {st.riskStatus.haltedReason && <p className="mt-3 rounded bg-amber-500/10 p-2 text-xs text-amber-300">No new entries: {st.riskStatus.haltedReason}</p>}
            </Card>

            <Card title="Equity">
              <Spark points={st.equity.map((e) => e.v)} />
            </Card>

            <Card title="Agent wallet">
              <p className="text-xs text-slate-400">Same address as the Agent wallet card at the top — copy it from there for the faucet.</p>
              {st.wallet.address ? (
                <div className="mt-2 space-y-2 text-sm">
                  <code className="block break-all font-mono text-cyan-300">{st.wallet.address}</code>
                  <a className="text-xs text-cyan-400 underline" href={`${ex}/address/${st.wallet.address}`} target="_blank" rel="noreferrer">Explorer</a>
                </div>
              ) : <p className="mt-2 text-sm text-slate-400">No PRIVATE_KEY. Run npm run wallet:new.</p>}
            </Card>

            <Card title="Contracts">
              <div className="space-y-1 text-xs text-slate-400">
                <p className="text-slate-300">Testnet (execution)</p>
                <Addr l="SwapRouter02" a={cfg.testnet.router} ex={ex} /><Addr l="QuoterV2" a={cfg.testnet.quoter} ex={ex} /><Addr l="V3 Factory" a={cfg.testnet.factory} ex={ex} />
                {cfg.pairs.map((p) => <Addr key={p.id} l={`${p.id} pool`} a={p.testnetPool} ex={ex} />)}
                <p className="pt-2 text-slate-300">HSKSwap mainnet (read-only)</p>
                <Addr l="SwapRouter02" a={cfg.mainnet.router} ex={cfg.mainnet.explorer} /><Addr l="QuoterV2" a={cfg.mainnet.quoter} ex={cfg.mainnet.explorer} /><Addr l="Factory" a={cfg.mainnet.factory} ex={cfg.mainnet.explorer} />
                {cfg.pairs.map((p) => <Addr key={p.id} l={`${p.id} pool`} a={p.mainnetPool} ex={cfg.mainnet.explorer} />)}
              </div>
            </Card>
          </div>
        </div>
        <footer className="mt-8 text-center text-xs text-slate-500">HSK AI Agent · testnet only, no real funds · reference prices: HashKey Global / Binance · HSKSwap: app.hskswap.com</footer>
      </div>
    </main>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h2 className="mb-4 text-lg font-bold">{title}</h2>{children}</section>;
}
function Kpi({ label, value, cls = "" }: { label: string; value: string; cls?: string }) {
  return <div className="rounded-xl border border-slate-800 bg-slate-900 p-4"><p className="text-xs text-slate-400">{label}</p><p className={`mt-1 text-xl font-bold ${cls}`}>{value}</p></div>;
}
function Mini({ l, v }: { l: string; v: string }) {
  return <div className="rounded-lg bg-slate-950 p-2"><p className="text-[11px] text-slate-500">{l}</p><p className="break-words font-semibold">{v}</p></div>;
}
function Addr({ l, a, ex }: { l: string; a: string; ex: string }) {
  return <div className="flex justify-between gap-2"><span>{l}</span><a className="text-cyan-400 hover:underline" href={`${ex}/address/${a}`} target="_blank">{short(a)}</a></div>;
}
function SignalBadge({ side, conf }: { side?: string; conf: number | null }) {
  const c = side === "LONG" ? "bg-emerald-500/20 text-emerald-300" : side === "SHORT" ? "bg-rose-500/20 text-rose-300" : "bg-slate-800 text-slate-300";
  return <span className={`rounded px-2 py-0.5 text-xs font-bold ${c}`}>{side ?? "…"}{conf ? ` ${conf}%` : ""}</span>;
}
function Spark({ points }: { points: number[] }) {
  if (points.length < 2) return <p className="text-sm text-slate-400">Collecting data…</p>;
  const min = Math.min(...points), max = Math.max(...points), span = max - min || 1;
  const d = points.map((p, i) => `${(i / (points.length - 1)) * 300},${80 - ((p - min) / span) * 70 - 5}`).join(" ");
  return <div><svg viewBox="0 0 300 80" className="h-24 w-full"><polyline fill="none" stroke="#22d3ee" strokeWidth="2" points={d} /></svg>
    <div className="flex justify-between text-xs text-slate-500"><span>min ${min.toFixed(2)}</span><span>max ${max.toFixed(2)}</span></div></div>;
}
