"use client";

import { useEffect, useMemo, useState } from "react";
import type { Address } from "viem";
import {
  executeWalletSwap, quoteSwap, sendErc20, sendNativeHsk, walletError, HSK_TESTNET_ID,
  type EthereumProvider, type TokenInfo,
} from "../../lib/browser-wallet";
import { useWallet } from "../hooks/useWallet";

export type ClientPair = { id: string; fee: number; ref: string; testnetPool: string; mainnetPool: string; base: TokenInfo; quote: TokenInfo };
export type ClientCfg = {
  testnet: { chainId?: number; name?: string; rpc: string; explorer: string; faucet: string; router: string; quoter: string; factory: string };
  tokens: TokenInfo[];
  pairs: ClientPair[];
};

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const fmtBal = (v: number | undefined) => (v === undefined ? "—" : v === 0 ? "0" : v >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 2 }) : v.toPrecision(6));

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement("textarea");
      el.value = text;
      el.setAttribute("readonly", "");
      el.style.position = "fixed";
      el.style.left = "-9999px";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      el.remove();
    }
    setOk(true);
    setTimeout(() => setOk(false), 1600);
  };
  return (
    <button type="button" onClick={copy} disabled={!text} className="rounded-lg border border-cyan-500/60 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-40">
      {ok ? "Copied" : label}
    </button>
  );
}

/** Prominent card with the full burner address + Copy, so it can be pasted cleanly into the faucet. */
export function AgentWalletCard({ address, explorer, faucet, balances, gasOk }: {
  address: string | null; explorer: string; faucet: string; balances: Record<string, number>; gasOk: boolean;
}) {
  return (
    <section className="rounded-xl border border-cyan-500/30 bg-slate-900 p-5">
      <h2 className="mb-1 text-lg font-bold">Agent wallet</h2>
      <p className="mb-3 text-xs text-slate-400">This is the burner the agent uses on HSK testnet. Copy the address — don’t type it — and paste it into the faucet. Typing it by hand is a common cause of “invalid wallet address”.</p>
      {address ? (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="block flex-1 break-all rounded-lg bg-slate-950 px-3 py-2 font-mono text-sm text-cyan-300">{address}</code>
            <div className="flex gap-2">
              <CopyButton text={address} label="Copy address" />
              <a className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-500" href={`${explorer}/address/${address}`} target="_blank" rel="noreferrer">Explorer</a>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {["HSK", "USDT", "WHSK", "WETH"].map((k) => (
              <div key={k} className="rounded-lg bg-slate-950 p-2"><p className="text-[11px] text-slate-500">{k}</p><p className="font-semibold">{fmtBal(balances[k] ?? 0)}</p></div>
            ))}
          </div>
          {!gasOk && (
            <p className="mt-3 text-xs text-amber-300">
              No test HSK for gas. Open the faucet, paste the copied address, then come back and run <code className="rounded bg-slate-800 px-1">npm run faucet:tokens</code> for test USDT/WHSK/WETH, or use Fund the agent below.{" "}
              <a className="underline" href={faucet} target="_blank" rel="noreferrer">{faucet}</a>
            </p>
          )}
        </>
      ) : (
        <p className="text-sm text-slate-400">No PRIVATE_KEY configured. In the project folder run <code className="rounded bg-slate-800 px-1">npm run wallet:new</code> and restart the dashboard.</p>
      )}
    </section>
  );
}

export function WalletBar({ cfg, wallet }: { cfg: ClientCfg; wallet: ReturnType<typeof useWallet> }) {
  const [open, setOpen] = useState(false);
  const onTestnet = wallet.chainId === HSK_TESTNET_ID;
  const many = wallet.wallets.length > 1;
  if (wallet.installed === false) {
    return (
      <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
        No browser wallet found. Install{" "}
        <a className="underline" href="https://rabby.io/" target="_blank" rel="noreferrer">Rabby</a>
        {" or "}
        <a className="underline" href="https://metamask.io/download/" target="_blank" rel="noreferrer">MetaMask</a>
        {" "}and refresh this page. WalletConnect is not included (it needs a cloud project ID).
      </div>
    );
  }
  if (!wallet.address) {
    const label = wallet.busy ? "Connecting…" : many ? "Connect Wallet" : wallet.wallets[0] ? `Connect ${wallet.wallets[0].info.name}` : "Connect Wallet";
    return (
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <button
            onClick={() => { if (many) setOpen((o) => !o); else void wallet.connect(); }}
            disabled={wallet.busy || wallet.installed === null}
            className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            {label}
          </button>
          {open && many && (
            <div className="absolute right-0 z-30 mt-2 w-56 rounded-lg border border-slate-700 bg-slate-900 p-1 shadow-xl">
              <p className="px-3 py-1 text-[11px] uppercase tracking-wide text-slate-500">Choose a wallet</p>
              {wallet.wallets.map((w) => (
                <button
                  key={w.info.rdns}
                  onClick={() => { setOpen(false); void wallet.connect(w.info.rdns); }}
                  className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-slate-800"
                >
                  {w.info.icon ? <img src={w.info.icon} alt="" className="h-5 w-5 rounded" /> : <span className="h-5 w-5 rounded bg-slate-700" />}
                  <span>{w.info.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {wallet.error && <span className="text-xs text-rose-300">{wallet.error}</span>}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {wallet.walletName && <span className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300">{wallet.walletName}</span>}
      <span className={`rounded-full px-3 py-1 ${onTestnet ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/20 text-rose-300"}`}>
        {onTestnet ? "HSK testnet · 133" : `Wrong network · chain ${wallet.chainId ?? "?"}`}
      </span>
      <a className="rounded-full bg-slate-800 px-3 py-1 font-mono text-cyan-300" href={`${cfg.testnet.explorer}/address/${wallet.address}`} target="_blank" rel="noreferrer">{short(wallet.address)}</a>
      <span className="hidden text-xs text-slate-400 sm:inline">
        {["HSK", "USDT", "WHSK", "WETH"].map((k) => `${k} ${fmtBal(wallet.balances[k] ?? 0)}`).join(" · ")}
      </span>
      {!onTestnet && (
        <button onClick={wallet.switchToTestnet} className="rounded-lg bg-amber-400 px-3 py-1 text-xs font-bold text-slate-950">Switch to HSK testnet</button>
      )}
      <button onClick={wallet.disconnect} className="rounded-lg border border-slate-600 px-3 py-1 text-xs text-slate-300 hover:border-rose-400">Disconnect</button>
      {wallet.error && <span className="text-xs text-rose-300">{wallet.error}</span>}
    </div>
  );
}

export function YourWalletCard({ wallet, explorer }: { wallet: ReturnType<typeof useWallet>; explorer: string }) {
  if (!wallet.address) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="mb-2 text-lg font-bold">Your wallet</h2>
        <p className="text-sm text-slate-400">Connect a wallet in the header (Rabby, MetaMask, or any injected EIP-6963 wallet) to see balances, swap, or fund the agent. Testnet only.</p>
      </section>
    );
  }
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <h2 className="mb-3 text-lg font-bold">Your wallet</h2>
      <a className="break-all font-mono text-sm text-cyan-400 underline" href={`${explorer}/address/${wallet.address}`} target="_blank" rel="noreferrer">{wallet.address}</a>
      <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        {["HSK", "USDT", "WHSK", "WETH"].map((k) => (
          <div key={k} className="rounded-lg bg-slate-950 p-2"><p className="text-[11px] text-slate-500">{k}</p><p className="font-semibold">{fmtBal(wallet.balances[k] ?? 0)}</p></div>
        ))}
      </div>
      {wallet.chainId !== HSK_TESTNET_ID && <p className="mt-3 text-xs text-amber-300">Switch to HSK Chain Testnet (133) before sending any transaction.</p>}
    </section>
  );
}

export function ManualSwapPanel({ cfg, wallet, slippageDefault, onTraded }: {
  cfg: ClientCfg; wallet: ReturnType<typeof useWallet>; slippageDefault: number; onTraded?: () => void;
}) {
  const [pairId, setPairId] = useState(cfg.pairs[0]?.id ?? "");
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [amount, setAmount] = useState("10");
  const [slip, setSlip] = useState(String(slippageDefault || 1));
  const [quote, setQuote] = useState<{ out: number; min: number; price: number } | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [tx, setTx] = useState("");

  const pair = cfg.pairs.find((p) => p.id === pairId) ?? cfg.pairs[0];
  const tokenIn = side === "BUY" ? pair?.quote : pair?.base;
  const tokenOut = side === "BUY" ? pair?.base : pair?.quote;
  const amt = Number(amount);
  const slipBps = Math.round(Number(slip) * 100);

  useEffect(() => {
    if (!pair || !tokenIn || !tokenOut || !(amt > 0)) { setQuote(null); return; }
    let cancel = false;
    setQuoting(true);
    const t = setTimeout(() => {
      quoteSwap(cfg.testnet.rpc, cfg.testnet.quoter as Address, tokenIn, tokenOut, amt, pair.fee)
        .then((q) => {
          if (cancel) return;
          const min = q.amountOutHuman * (1 - (Number.isFinite(slipBps) ? slipBps : 100) / 10_000);
          setQuote({ out: q.amountOutHuman, min, price: side === "BUY" ? amt / q.amountOutHuman : q.amountOutHuman / amt });
          setQuoting(false);
        })
        .catch((e) => { if (!cancel) { setQuote(null); setQuoting(false); setMsg(walletError(e)); } });
    }, 400);
    return () => { cancel = true; clearTimeout(t); };
  }, [pairId, side, amount, slip, cfg.testnet.rpc, cfg.testnet.quoter, pair, tokenIn, tokenOut, amt, slipBps]);

  const swap = async () => {
    if (!wallet.provider || !wallet.address || !pair || !tokenIn || !tokenOut) return;
    if (wallet.chainId !== HSK_TESTNET_ID) { setMsg("Switch to HSK Chain Testnet (133) first."); return; }
    if (!(amt > 0) || !Number.isFinite(slipBps) || slipBps < 1 || slipBps > 2000) { setMsg("Check amount and slippage (0.01%–20%)."); return; }
    setBusy("swapping"); setMsg(""); setTx("");
    try {
      const res = await executeWalletSwap({
        provider: wallet.provider, account: wallet.address, rpc: cfg.testnet.rpc, explorer: cfg.testnet.explorer,
        router: cfg.testnet.router as Address, quoter: cfg.testnet.quoter as Address,
        tokenIn, tokenOut, amountIn: amt, fee: pair.fee, slippageBps: slipBps,
      });
      setTx(res.hash);
      const received = res.received || res.quotedOut;
      const price = side === "BUY" ? amt / received : received / amt;
      const usd = side === "BUY" ? amt : received;
      const qty = side === "BUY" ? received : amt;
      await fetch("/api/trades", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pair: pair.id, side, qty, price, usd, txHash: res.hash, wallet: wallet.address,
          reason: `manual swap: ${amt} ${tokenIn.symbol} → ${received.toPrecision(6)} ${tokenOut.symbol}`,
        }),
      });
      setMsg(`Swap confirmed. Received ${received.toPrecision(6)} ${tokenOut.symbol}.`);
      await wallet.refreshBalances();
      onTraded?.();
    } catch (e) { setMsg(walletError(e)); }
    finally { setBusy(""); }
  };

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <h2 className="mb-1 text-lg font-bold">Manual swap</h2>
      <p className="mb-4 text-xs text-slate-400">Signed by your connected wallet, not the agent key. Testnet only — the app refuses any chain other than 133. Quote is from QuoterV2; the swap goes through SwapRouter02 with slippage and a deadline.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm text-slate-400">Pair
          <select value={pairId} onChange={(e) => setPairId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-slate-100">
            {cfg.pairs.map((p) => <option key={p.id} value={p.id}>{p.id}</option>)}
          </select>
        </label>
        <label className="text-sm text-slate-400">Side
          <select value={side} onChange={(e) => setSide(e.target.value as "BUY" | "SELL")} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-slate-100">
            <option value="BUY">BUY {pair?.base.symbol} with {pair?.quote.symbol}</option>
            <option value="SELL">SELL {pair?.base.symbol} for {pair?.quote.symbol}</option>
          </select>
        </label>
        <label className="text-sm text-slate-400">Amount ({tokenIn?.symbol})
          <input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-slate-100" />
        </label>
      </div>
      <label className="mt-3 block text-sm text-slate-400">Slippage %
        <input type="number" min="0.01" max="20" step="0.05" value={slip} onChange={(e) => setSlip(e.target.value)} className="mt-1 w-32 rounded-lg border border-slate-700 bg-slate-950 p-2 text-slate-100" />
      </label>
      <div className="mt-3 rounded-lg bg-slate-950 p-3 text-sm">
        {quoting && <p className="text-slate-400">Quoting…</p>}
        {!quoting && quote && tokenOut && (
          <p>Quote: <span className="font-semibold text-cyan-300">{quote.out.toPrecision(6)} {tokenOut.symbol}</span> · min after slippage {quote.min.toPrecision(6)} · effective price {quote.price.toPrecision(6)} {pair?.quote.symbol}/{pair?.base.symbol}</p>
        )}
        {!quoting && !quote && <p className="text-slate-500">Enter an amount to see a QuoterV2 quote.</p>}
      </div>
      <button
        onClick={swap}
        disabled={!wallet.address || !!busy || !quote || wallet.chainId !== HSK_TESTNET_ID}
        className="mt-4 w-full rounded-lg bg-cyan-500 p-3 font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
      >
        {!wallet.address ? "Connect a wallet first" : busy ? "Confirm in your wallet…" : wallet.chainId !== HSK_TESTNET_ID ? "Switch to HSK testnet first" : `Swap on testnet`}
      </button>
      {msg && <p className="mt-3 text-sm text-slate-200">{msg}</p>}
      {tx && <p className="mt-1 text-sm"><a className="text-cyan-400 underline" href={`${cfg.testnet.explorer}/tx/${tx}`} target="_blank" rel="noreferrer">View transaction</a></p>}
    </section>
  );
}

export function FundAgentPanel({ cfg, wallet, agentAddress }: { cfg: ClientCfg; wallet: ReturnType<typeof useWallet>; agentAddress: string | null }) {
  const tokens = useMemo(() => {
    const by = Object.fromEntries(cfg.tokens.map((t) => [t.symbol, t]));
    return ["USDT", "WHSK", "WETH"].map((s) => by[s]).filter(Boolean);
  }, [cfg.tokens]);
  const [hsk, setHsk] = useState("0.05");
  const [amts, setAmts] = useState<Record<string, string>>({ USDT: "20", WHSK: "0", WETH: "0" });
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [txs, setTxs] = useState<string[]>([]);

  const send = async () => {
    if (!wallet.provider || !wallet.address) { setMsg("Connect a wallet first."); return; }
    if (!agentAddress) { setMsg("Agent burner address is not available yet."); return; }
    if (wallet.chainId !== HSK_TESTNET_ID) { setMsg("Switch to HSK Chain Testnet (133) first."); return; }
    const to = agentAddress as Address;
    setBusy("sending"); setMsg(""); setTxs([]);
    const hashes: string[] = [];
    try {
      const h = Number(hsk);
      if (h > 0) {
        setBusy("Sending HSK…");
        hashes.push(await sendNativeHsk({ provider: wallet.provider, account: wallet.address, rpc: cfg.testnet.rpc, explorer: cfg.testnet.explorer, to, amount: h }));
      }
      for (const t of tokens) {
        const n = Number(amts[t.symbol] ?? 0);
        if (!(n > 0)) continue;
        setBusy(`Sending ${t.symbol}…`);
        hashes.push(await sendErc20({ provider: wallet.provider as EthereumProvider, account: wallet.address, rpc: cfg.testnet.rpc, explorer: cfg.testnet.explorer, token: t, to, amount: n }));
      }
      if (!hashes.length) { setMsg("Enter at least one amount greater than 0."); return; }
      setTxs(hashes);
      setMsg(`Sent ${hashes.length} transfer(s) to the agent wallet.`);
      await wallet.refreshBalances();
    } catch (e) { setMsg(walletError(e)); setTxs(hashes); }
    finally { setBusy(""); }
  };

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <h2 className="mb-1 text-lg font-bold">Fund the agent</h2>
      <p className="mb-3 text-xs text-slate-400">Send test HSK (gas) and/or test tokens from your connected wallet to the agent burner, in one click. Each asset is a separate transaction you’ll confirm in your wallet.</p>
      {agentAddress ? (
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <code className="block flex-1 break-all rounded-lg bg-slate-950 px-3 py-2 font-mono text-xs text-cyan-300">{agentAddress}</code>
          <CopyButton text={agentAddress} label="Copy address" />
        </div>
      ) : <p className="mb-3 text-sm text-amber-300">No agent address in /api/state — run npm run wallet:new first.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm text-slate-400">HSK (gas)
          <input type="number" min="0" step="any" value={hsk} onChange={(e) => setHsk(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-slate-100" />
        </label>
        {tokens.map((t) => (
          <label key={t.symbol} className="text-sm text-slate-400">{t.symbol}
            <input type="number" min="0" step="any" value={amts[t.symbol] ?? "0"} onChange={(e) => setAmts((s) => ({ ...s, [t.symbol]: e.target.value }))} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-slate-100" />
          </label>
        ))}
      </div>
      <button onClick={send} disabled={!wallet.address || !!busy || !agentAddress || wallet.chainId !== HSK_TESTNET_ID} className="mt-4 w-full rounded-lg bg-cyan-500 p-3 font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-40">
        {!wallet.address ? "Connect a wallet first" : busy || "Send to agent"}
      </button>
      {msg && <p className="mt-3 text-sm text-slate-200">{msg}</p>}
      {txs.map((h) => <p key={h} className="mt-1 text-sm"><a className="text-cyan-400 underline" href={`${cfg.testnet.explorer}/tx/${h}`} target="_blank" rel="noreferrer">{short(h)}</a></p>)}
    </section>
  );
}

export { useWallet };
