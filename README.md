# HSK AI Agent: autonomous trading agent for HSKSwap (HSK Chain testnet)

An AI trading agent for **HSKSwap** (https://app.hskswap.com), the Uniswap V3-style DEX on HSK Chain (formerly HashKey Chain). It:

- **monitors markets** every N seconds: on-chain pool state (`slot0`, liquidity) and executable QuoterV2 quotes on **testnet**, the real **HSKSwap mainnet** pools (read-only), and CEX reference prices/candles (HashKey Global, Binance fallback);
- **finds signals** with EMA20/50, RSI14, MACD, Bollinger Bands, ATR, volume confirmation by candle colour and multi-timeframe gating (5m/15m/1h/4h/1d, at least 3 of 5 must agree). Only closed candles are used;
- **spots arbitrage and spreads**: DEX vs reference (at the executable price for your trade size), testnet vs HSKSwap mainnet, HSKSwap mainnet vs reference, and alternate routes through other pools;
- **executes swaps on its own** through SwapRouter02 with a slippage limit (`amountOutMinimum` from a fresh QuoterV2 quote) and a **deadline** (`multicall(deadline, …)`). Every transaction is simulated before it is sent;
- **enforces strict risk rules**: ATR stop-loss and take-profit, per-trade, per-pair and total exposure caps, a daily loss limit, a max number of entries per hour, a price-impact cap, a pool-vs-reference sanity cap, pause, and a **kill switch**;
- has a **chat interface** to see positions and PnL live and to change position size, trade frequency, risk appetite and target assets.

> **Testnet only. No real funds.** The agent can sign transactions only on chain 133 (`assertTestnet()`) and only reads from mainnet. Dry-run is on by default.

---

## HSK Chain Horizon Hackathon · Seoul

This project is a Track 1 (AI Agent Trading) entry for the [HSK Chain Horizon Hackathon · Seoul](https://dorahacks.io/hackathon/hskchainseoul/detail) on DoraHacks. Submission deadline: **3 December 2026, 13:00 KST (05:00 WAT)**. A paste-ready BUIDL draft, demo script, pitch copy, and checklist ship in the separate pack `hsk-submission.zip` (see `docs/hackathon/` in this repo for the same markdown).

## Quick start (copy-paste)

Requires **Node.js 20+** (tested with Node 24) and npm. The dashboard runs at **http://localhost:3000**.

### Mac / Linux (bash or zsh)

```bash
# 1. unzip and install
unzip hsk-ai-agent.zip -d hsk-ai-agent && cd hsk-ai-agent
npm install

# 2. env file + burner wallet (writes PRIVATE_KEY into .env.local and prints ONLY the address)
cp .env.example .env.local
npm run wallet:new

# 3. optional: check that every contract address responds on-chain
npm run check:chain

# 4. terminal 1: the agent loop (runs headless; keeps going when the browser is closed)
npm run agent

# 5. terminal 2: the dashboard
npm run build && npm start        # production build at http://localhost:3000
# or: npm run dev                 # dev mode at http://localhost:3000
```

### Windows (PowerShell)

```powershell
# 1. unzip and install
Expand-Archive hsk-ai-agent.zip -DestinationPath hsk-ai-agent; cd hsk-ai-agent
npm install

# 2. env file + burner wallet
Copy-Item .env.example .env.local
npm run wallet:new

# 3. optional: on-chain address check
npm run check:chain

# 4. window 1: the agent loop
npm run agent

# 5. window 2: the dashboard at http://localhost:3000
npm run build; npm start
# or: npm run dev
```

Windows **cmd.exe**: use `copy .env.example .env.local` for step 2 and `npm run build && npm start` for step 5. Everything else is the same.

Open **http://localhost:3000**. The header badge shows `Agent running · tick N` once `npm run agent` is up.

### Dry-run vs live

| Mode | How | What happens |
|---|---|---|
| **Dry-run** (default) | `DRY_RUN=true` in `.env.local` | Full pipeline with real on-chain data. Fills are simulated at the **real QuoterV2 quote** from the testnet pool against a paper balance (`DRY_RUN_START_USDT`, default 1000). Nothing is sent on-chain. |
| **Live (testnet)** | 1) Get test HSK for the burner at https://faucet.hskchain.net/faucet (has a reCAPTCHA, so it needs a browser). 2) `npm run faucet:tokens` claims test USDT/WHSK/WETH. 3) Set `DRY_RUN=false` in `.env.local`. 4) Restart `npm run agent`. 5) Type **`go live`** in the chat. | Real testnet swaps: approve exact amount, quote, `minOut`, SwapRouter02 `multicall(deadline,[exactInputSingle])`, wait for receipt, record the actual amount received. Tx links appear in the trade log. |

Going live takes all three: the env flag, the chat switch, and a funded wallet (at least `MIN_GAS_HSK`). If any one is missing, the agent stays in dry-run and shows why in the header. Type **`dry run`** in the chat to go back at any time.

Edit the env file with `nano .env.local` (Mac/Linux) or `notepad .env.local` (Windows).

Other scripts: `npm run agent:once` (one tick, for smoke tests), `npm run typecheck`.


## Connect a browser wallet (MetaMask)

The dashboard talks to **injected EIP-1193 wallets** (Rabby, MetaMask, and others) via **EIP-6963** discovery. If more than one wallet is installed, Connect Wallet opens a picker — it does **not** force MetaMask (important when Rabby and MetaMask are both present). The last wallet you used is remembered; otherwise Rabby is preferred if it is announced, then the page-default injected provider. WalletConnect is not included — it needs a cloud project ID.

1. Start the dashboard (`npm run dev` or `npm start`) and open **http://localhost:3000**.
2. Click **Connect Wallet** in the header and pick Rabby or MetaMask if both are listed. The wallet should prompt you to add/switch to **HSK Chain Testnet** (chain ID 133, RPC `https://testnet.hsk.xyz`, explorer `https://testnet-explorer.hskchain.net`, native token HSK). If the chain is unknown, the app calls `wallet_addEthereumChain` and then switches.
3. The header shows the wallet name, your address, and HSK / USDT / WHSK / WETH balances. Use **Disconnect** to drop the session (`wallet_revokePermissions` when the wallet supports it). If you have no wallet installed, a message with Rabby and MetaMask download links is shown instead of the button.
4. **Agent wallet** card (top of the page) shows the burner’s full address and a **Copy address** button. Use that at https://faucet.hskchain.net/faucet — paste the copied address; typing it by hand is a common cause of “invalid wallet address”.
5. **Manual swap**: pick pair, side and amount, review the QuoterV2 quote, then confirm in MetaMask. The app approves the token if needed and calls SwapRouter02 `multicall(deadline, [exactInputSingle])` with `amountOutMinimum`. It **refuses** to send if the wallet is not on chain 133. The tx link is shown; the fill is recorded in the trade log as mode `WALLET` via `POST /api/trades`.
6. **Fund the agent**: enter amounts of test HSK and/or tokens and send them from your wallet to the burner in one click (one confirmation per asset).

These trades are signed by **your** wallet, not by the agent’s `PRIVATE_KEY`. No new npm packages are required (viem is already a dependency). After pulling updated source onto a machine that already has `node_modules` and `.env.local`, you only need to replace the changed files listed in the project report and restart `npm run dev` — a fresh `npm install` is not required unless `package.json` changed (it did not for this wallet work).


---

## Architecture

```mermaid
flowchart LR
  subgraph Data
    T[HSK testnet RPC<br/>pool slot0 + QuoterV2]:::c
    M[HSKSwap mainnet RPC<br/>read-only pools]:::c
    R[HashKey Global / Binance<br/>ticker + klines]:::c
  end
  subgraph Worker["agent/worker.ts (npm run agent)"]
    S[Signal engine<br/>EMA RSI MACD BB ATR vol MTF]
    A[Arbitrage / spread scanner]
    K[Risk engine<br/>caps, stops, daily loss,<br/>rate limit, kill switch]
    X[Executor<br/>dry-run fill or SwapRouter02<br/>multicall deadline + minOut]
  end
  ST[(data/state.json<br/>data/settings.json<br/>data/commands.json)]
  UI[Next.js dashboard + chat<br/>localhost:3000]
  API[/api/state, /api/chat/]
  T --> S & A
  M --> A
  R --> S & A
  S --> K
  A --> K
  K --> X
  X -->|testnet only| T
  X --> ST
  ST --> API --> UI
  UI -->|commands| API -->|settings / queued closes, buys| ST
  ST --> K
  classDef c fill:#0f172a,stroke:#22d3ee,color:#e2e8f0
```

**Each tick** (default every 30s, change it with `set frequency 1m`):
1. Load settings, check wallet balances, and work out the mode (LIVE only if env + chat + gas are all OK).
2. For each pair: read the testnet pool, the HSKSwap mainnet pool, the reference ticker, 120 closed 5m candles and 5 timeframe trends, then compute the signal.
3. Quote buy and sell for the trade size on QuoterV2 to get the effective DEX price and price impact. Check alternate routes.
4. Arbitrage scan.
5. Mark open positions at the **executable exit quote**.
6. Run queued chat actions (close, buy, kill).
7. Exits: stop-loss, take-profit, signal flip, or arb exit when the DEX is rich. **Exits are never blocked by risk gates.**
8. Entries: arbitrage BUY, signal LONG, or a manual chat buy. Each one goes through the entry gate, the pool sanity cap, the impact cap and position sizing.
9. Save state and the equity curve.

### Files

| Path | What |
|---|---|
| `agent/worker.ts` | Headless agent loop |
| `lib/config.ts` | Chains, contract addresses (env-overridable), pairs |
| `lib/chain.ts` | viem clients, V3 pool math, QuoterV2, swap execution, testnet guard |
| `lib/reference.ts` | HashKey Global + Binance fallback (ticker, closed klines) |
| `lib/indicators.ts`, `lib/signals.ts` | Indicator maths and the signal engine (ported from the HSK AI Trader dashboard) |
| `lib/arbitrage.ts` | Spread and arbitrage detection |
| `lib/risk.ts` | Risk presets, entry gate, position sizing |
| `lib/commands.ts` | Chat parser (rules + optional LLM) |
| `lib/store.ts` | JSON store shared by the worker and the API |
| `app/page.tsx`, `app/api/*` | Dashboard and API routes |
| `lib/browser-wallet.ts`, `app/hooks/useWallet.ts`, `app/components/WalletUi.tsx` | MetaMask connect, manual swap, fund-the-agent |
| `app/api/trades/route.ts` | Records wallet-signed swaps in the trade log (mode `WALLET`) |
| `scripts/*` | `wallet:new`, `check:chain`, `faucet:tokens` |

---

## Risk controls

| Control | low | medium (default) | high |
|---|---|---|---|
| Max single trade | $25 | $50 | $100 |
| Max position per pair | $100 | $250 | $500 |
| Max total exposure | $150 | $400 | $800 |
| Stop-loss | 1.0 × ATR | 1.5 × ATR | 2.0 × ATR |
| Take-profit | 2.0 × ATR | 3.0 × ATR | 4.0 × ATR |
| Max entries per hour | 2 | 4 | 8 |
| Daily loss limit (realized + unrealized) | $10 | $25 | $50 |
| Slippage (`amountOutMinimum`) | 0.5% | 1% | 2% |
| Max price impact (on top of the pool fee) | 0.5% | 1% | 2% |
| Min signal confidence | 80% | 65% | 50% |
| Pool vs reference sanity cap | 5% | 10% | 20% |
| Arbitrage buffer over costs | 0.5% | 0.3% | 0.2% |

- **Stop and target** are set at entry from ATR% (5m) applied to the effective entry price. The stop has a **1% floor**, because the round-trip pool fee alone is 0.6%, and the target is always at least 2× the stop distance. Both are checked every tick against the **executable sell quote**, not the spot price.
- **Daily loss limit** blocks new entries for the rest of the UTC day. Exits keep running.
- **Kill switch** (`kill` in the chat): pauses the agent, closes all positions at the next tick, and blocks new entries until `reset kill` and `resume`.
- **Pool sanity cap**: if the testnet pool is more than X% away from the reference, the agent refuses directional entries and marks the arb as BLOCKED. This guards against stale or thin pools and manipulation.
- **Execution safety**: chain ID must be 133, swaps are simulated before sending, approvals are for the exact amount, there's a deadline on every swap, and `minOut` comes from a fresh quote.
- Overrides from the chat: `set stop 2 atr`, `set target 4 atr`, `set daily loss 15`, `set max trades 3`, `set slippage 0.5%`. `set risk <level>` clears them.

### Arbitrage maths
`gross = (refBid − dexBuy) / dexBuy` for a DEX buy (and the mirror for a sell), where `dexBuy` is the **QuoterV2 effective price for your trade size**, so the 0.3% pool fee and price impact are already included. `cost = gas_usd / size + 0.10% hypothetical CEX hedge fee + buffer`. A trade is actionable only if `gross − cost > 0` and the pool passes the sanity cap. The agent executes only the **DEX leg**. It has no CEX account, so a "buy cheap" arb is held as inventory and sold when the pool is rich or the stop or target hits.

---

## Chat commands

```
status | positions | pnl | signals | arb | wallet | settings
set risk low|medium|high          (also "set risk to low", "aggressive", "conservative")
set size 40                       (USDT per trade; "position size 50")
set frequency 1m                  ("trade every 5 minutes", "every 30s")
trade only WHSK/USDT | only trade HSK | trade all | add WETH | remove WETH
set stop 2 atr | set target 4 atr | set daily loss 15 | set max trades 3 | set slippage 0.5%
arbitrage on|off | signals on|off
buy $20 of WHSK | close WHSK | close all | pause | resume
kill | reset kill | go live | dry run
```
If `OPENAI_API_KEY` is set, messages the rules don't recognise are turned into one of these commands by the LLM, or answered from the agent state. Without a key, the rule parser handles everything.

---

## Contracts and sources

Every address below was checked on-chain on 2026-11-28 with `npm run check:chain`: bytecode present, token `symbol()`/`decimals()`, `factory.getPool(base, USDT, 3000)` returns the pool, and a QuoterV2 quote succeeds.

**HSK Chain testnet** (chain 133, RPC `https://testnet.hsk.xyz`, explorer `https://testnet-explorer.hskchain.net`, faucet `https://faucet.hskchain.net/faucet`). Source: HSK Chain docs, *Network Info* and *Faucets*.

> **HSKSwap is not officially deployed on testnet.** The contracts below are the stock **Uniswap V3** factory, SwapRouter02 and QuoterV2 that HSKSwap forks (same bytecode sizes as HSKSwap mainnet: 24535 / 24497 / 8273 bytes), plus mintable test tokens and seeded pools. All of it was deployed on testnet by the **Kedia** hackathon project. Source: github.com/AAYUSH-GUPTA-coder/Kedia, `ABI/addresses.testnet.json`. Every address can be overridden in `.env.local`.

| Contract | Address |
|---|---|
| UniswapV3Factory | `0xBBBa907fF17A369033FFA51FCdcF3d67738E41D9` |
| SwapRouter02 | `0x7Ca4972B9a8b2D882c2D84c3e9217AD1753FfEE6` |
| QuoterV2 | `0x75B491DC839A13BcEc836E7E8c4305Ed4fD40F68` |
| Test USDT (6 dec, has `faucet()`) | `0x9768C04C9bC6297bB97ebc7FdE519018A693Bc86` |
| Test WHSK (18 dec, has `faucet()`) | `0xb8c7e1f97C2D6C1893B1fEe7D0c42A9468761908` |
| Test WETH (18 dec, has `faucet()`) | `0x1922968E9A8131FEda8bD04c1dD0312A78a0356C` |
| WHSK/USDT 0.3% pool | `0xe65fC10110B3e6f6d252bE49F94e06De3e62718F` |
| WETH/USDT 0.3% pool | `0x17d5A9db9B88424F64314E280e7c5b40954F7242` |

**HSKSwap mainnet** (chain 177, read-only). Sources: Blockscout labels `0x972c…` as `UniswapV3Factory`. Kedia `ABI/addresses.json`. Pool and token addresses are also cited by the SayTrade (DoraHacks build 51453), HashPulse and hsk-pilot hackathon projects. The HSKSwap web app returns HTTP 403 to automated fetches, so it couldn't be cross-checked there.

| Contract | Address |
|---|---|
| Factory | `0x972cA9D1662F5e029cD18327D29026532E84c742` |
| SwapRouter02 | `0x2c16f75b95Cf1390c328aB70e2CEE7f4b80bD8F3` |
| QuoterV2 | `0x603f70466fDdbE3F238220B9a74FFF419a2BbFDD` |
| WHSK | `0xB210D2120d57b758EE163cFfb43e73728c471Cf1` |
| USDT | `0xF1B50eD67A9e2CC94Ad3c477779E2d4cBfFf9029` |
| WETH | `0xefd4bC9afD210517803f293ABABd701CaeeCdfd0` |
| WHSK/USDT 0.3% pool | `0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC` |
| WETH/USDT 0.3% pool | `0xb92b79ed6b370d5cfee2e14b1d0983c258304c16` |

Reference data: HashKey Global public API (`/quote/v1/ticker/24hr`, `/quote/v1/klines`, which list HSKUSDT and ETHUSDT). Binance (`api.binance.com`, then `data-api.binance.vision`) is the fallback. Binance doesn't list HSK.

---

## Demo script for judges (about 5 minutes)

1. **Show it's headless.** Terminal 1: `npm run agent`. Each tick prints the testnet block, pool price, HSKSwap mainnet price, reference price and the signal. Close the browser and it keeps ticking.
2. **Dashboard** at http://localhost:3000. Show the Markets table: testnet pool vs real HSKSwap mainnet vs HashKey Global, deviation and price impact for the trade size.
3. **Signals panel.** Show the indicator values and the 5 timeframe chips, and explain the WAIT handling (needs 4 of 6 conditions and at least 3 of 5 timeframes).
4. **Arbitrage scanner.** The WHSK testnet pool sits about 8–9% above the reference, so it's flagged *DEX rich, actionable (needs inventory)*. WETH is about 34% off and gets **BLOCKED** by the sanity cap. HSKSwap mainnet vs reference is within about 0.5%, so it's not worth trading after fees.
5. **Chat:**
   - `status` / `settings`
   - `set risk low` (shows the tighter limits), then `set risk medium`
   - `set size 20`, `trade every 1m`, `only trade HSK`
   - `buy $20 of WHSK`: at the next tick a DRY BUY fills at the real QuoterV2 price, with the stop at −1% and the target at +2%
   - `positions`, `pnl`: live mark at the executable sell quote, showing the round-trip fee cost
   - `buy 30 WETH`: **rejected** by the pool sanity cap (see the agent log)
   - `kill`: all positions close at the next tick and entries are blocked. `resume` is refused until `reset kill`
   - `go live`: explains exactly what's still needed (env flag, gas). It can never touch mainnet
6. **Connect Wallet** (MetaMask): show the Agent wallet card + Copy button (for the faucet), connect, add/switch to chain 133, quote and (if funded) a testnet swap or a Fund-the-agent transfer. Wallet fills appear in the trade log as `WALLET`.
7. **Code tour:** `lib/chain.ts` `executeSwap()` (agent key), `lib/browser-wallet.ts` (MetaMask swaps), `lib/risk.ts`, `lib/arbitrage.ts`.

---

## Honest status / known gaps

- **Verified on the box:** on-chain reads on testnet and mainnet, QuoterV2 quotes, the signal engine, arbitrage detection, the risk gates, dry-run buy and sell through the chat, the kill switch, typecheck, `next build`, the dashboard rendering, and the chat API.
- **Not verified:** live swap execution. The burner has no test HSK because the faucet needs a reCAPTCHA. The live path (`executeSwap`) is the standard Uniswap V3 SwapRouter02 flow and the token `faucet()` calls pass simulation from the burner address, but no live swap has been sent yet.
- The testnet pools are seeded and mostly idle, so their price barely moves. Signals come from real HSK/ETH CEX candles, and execution prices come from the testnet pool. Stops and targets therefore rarely trigger on testnet unless someone trades the pool.
- The agent is spot only: SHORT means exit to USDT. The arbitrage executes only the DEX leg (no CEX hedge).
- "HSKSwap" on testnet means the Uniswap V3 contracts HSKSwap forks, deployed by a third party (Kedia), not by the HSKSwap team.
- Storage is a JSON file (single worker process). Use SQLite or Postgres for multiple agents.
