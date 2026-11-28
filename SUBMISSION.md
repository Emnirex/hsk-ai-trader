# HSK AI Agent — DoraHacks BUIDL draft

**Hackathon:** [HSK Chain Horizon Hackathon · Seoul](https://dorahacks.io/hackathon/hskchainseoul/detail) (DoraHacks)  
**Track:** AI Agent Trading (Track 1) — 6,000 USDT (1st 3,000 / 2nd 2,000 / 3rd 1,000)  
**Theme:** Technology Empowers Finance, Innovation Reconstructs Ecosystem  
**Deadline:** 3 December 2026, 13:00 KST (UTC+9) = **3 December 2026, 05:00 WAT (Lagos)**  
**Demo Day:** 5 December 2026, Seoul · Winners: 6 December 2026  
**Sources:** official DoraHacks detail page and the Korean Luma event page (`luma.com/mwn8lt3q`). The DoraHacks site itself is behind a WAF captcha from this machine; the detail text was retrieved via the public page snapshot and cross-checked with the Luma brief. No numbered rubric (e.g. “30% innovation”) is published — only the three qualitative criteria below.

Use this file as a paste-ready draft for the DoraHacks **Create a new BUIDL** form, then apply that BUIDL to the hackathon. Confirm the live form fields on the site — defaults across DoraHacks usually include name, one-liner, description, GitHub, demo video, demo/site URL, team, and socials. This event explicitly asks for a **demo video** and a **Git link**.

Replace every `[YOUR …]` placeholder before you submit.

---

## 1. DoraHacks BUIDL form — copy/paste

| Form field (typical) | Value |
|---|---|
| Project name | HSK AI Agent |
| One-liner / Vision | An autonomous HSKSwap trading agent on HSK Chain: on-chain quotes, signal confluence, spread detection, strict risk controls, and a chat UI to steer size, frequency, risk, and assets. |
| Track | AI Agent Trading (Track 1) |
| GitHub | `[GITHUB REPO LINK]` |
| Demo video | `[YOUR DEMO VIDEO LINK]` |
| Demo / website | Local: `http://localhost:3000` after `npm run dev` (see README). Hosted URL: `[YOUR HOSTED DEMO URL]` |
| Logo / cover | `[YOUR LOGO OR COVER IMAGE]` — or use `screenshots/dashboard-wallet.png` |
| Team | `[YOUR NAME]` · X: [@emnirex](https://x.com/emnirex) · Hertzflow Africa, region lead [@HertzflowAfrica](https://x.com/HertzflowAfrica) · add teammates if any |
| Contact | `[YOUR EMAIL]` · `[YOUR TELEGRAM]` |
| Socials | `[YOUR X / TELEGRAM / DISCORD LINKS]` |
| Testnet tx (execution proof) | `[TESTNET TX HASH]` — explorer: `https://testnet-explorer.hskchain.net/tx/[TESTNET TX HASH]` |
| Mainnet contracts used (read-only) | See §5. This project does **not** yet deploy a custom contract on HSK Chain mainnet (chain 177). |

### Description (paste into the BUIDL details box)

The markdown in **§2–§10** below is written to be pasted as the project description. It maps every Track 1 requirement to a shipped feature, states how the work meets the published judging criteria (completeness, technical maturity, innovation), lists official HSK Chain / HSKSwap integrations (bonus for recommended stack), and is honest about testnet execution and the mainnet-deployment rule.

---

## 2. Problem

On-chain trading on a DEX such as HSKSwap is still mostly manual: a trader watches prices, sizes a swap, sets a stop, and hopes they are at the keyboard when the book moves. Bots that do exist often skip risk limits, have no conversational control, or treat “AI” as a black box with no inspectable signals. The Track 1 brief asks for the other end of that spectrum: an agent that monitors markets, reads on-chain data, finds signals and spreads, executes on its own, and can be steered in plain language — with stop-loss and hard caps so it can aim at sustained results rather than a single lucky trade.

---

## 3. Solution

**HSK AI Agent** is a Next.js + viem agent for HSK Chain:

- A **headless worker** (`npm run agent`) keeps running when the browser is closed. Each tick it reads Uniswap V3-style pool `slot0` and **QuoterV2 executable quotes** on testnet, reads the **real HSKSwap pools on mainnet (read-only)**, and pulls HashKey Global (Binance fallback) reference prices and closed candles.
- A **signal engine** (EMA20/50, RSI14, MACD, Bollinger, ATR, volume-by-candle-colour, multi-timeframe gating) only fires when confluence is there; otherwise it stays on WAIT.
- An **arbitrage/spread scanner** compares the executable DEX price with the reference book, the testnet pool with HSKSwap mainnet, and alternate routes, and only marks a gap actionable after fees, gas, impact, and a sanity cap.
- **Execution** (testnet only) goes through SwapRouter02 with a fresh quote, `amountOutMinimum`, a `multicall` deadline, and a pre-send simulation. The worker will not sign on any chain other than 133.
- A **risk engine** enforces ATR stop-loss and take-profit, per-trade / per-pair / total caps, a daily loss limit, a max entries/hour cap, pause, and a kill switch. Exits are never blocked by the entry gate.
- A **chat interface** and a dashboard show positions and PnL live and accept commands to change position size, trade frequency, risk appetite, and target assets.
- A **browser wallet** (Rabby, MetaMask, or any EIP-6963 wallet) can swap or fund the agent burner. Those fills are logged as `WALLET`.

Dry-run is on by default: fills are simulated at the real QuoterV2 quote against paper USDT. Live testnet swaps need a funded burner, `DRY_RUN=false`, and the chat command `go live`.

---

## 4. Track 1 brief → shipped features

Official brief (DoraHacks Track 1 / HSKSwap): *“Build an AI agent for automated trading on a decentralized exchange such as HSKSwap. The agent should monitor markets, analyze on-chain data, identify signals and execute orders autonomously. It should spot arbitrage and spread opportunities in real time and aim for sustained profitability with strict risk controls and stop-loss rules. A conversational interface should let users see positions and profit and loss in real time and adjust position size, trade frequency, risk appetite and target assets.”*

| Brief requirement | Where it lives | What judges can see |
|---|---|---|
| Automated trading on a DEX such as HSKSwap | Worker + SwapRouter02 / QuoterV2; HSKSwap mainnet pools are read for signals | Dashboard Markets table; `lib/chain.ts`, `agent/worker.ts` |
| Monitor markets | Testnet + mainnet pool `slot0`, QuoterV2 quotes, HashKey Global / Binance tickers and klines | Markets table updates every tick (`npm run agent`) |
| Analyze on-chain data | Reserves/sqrt price, liquidity, executable buy/sell quotes, price impact, testnet vs mainnet | Markets + Arbitrage panels |
| Identify signals | EMA20/50, RSI14, MACD, Bollinger, ATR, volume confirmation, ≥3 of 5 timeframes | Signals panel; WAIT unless confluence |
| Execute orders autonomously | Headless `npm run agent` loop: entries, stops, targets, signal/arb exits | Trade log + agent log; needs funded testnet wallet for a live tx |
| Spot arbitrage / spread in real time | DEX vs reference (at trade size), testnet vs HSKSwap mainnet, mainnet vs reference, route comparison | Arbitrage & spread scanner; sanity cap blocks stale/thin pools |
| Sustained profitability + strict risk + stop-loss | ATR stop/target, daily loss limit, size caps, rate limit, impact cap, pause, kill switch | Agent settings + chat (`set risk low`, `kill`) |
| Conversational UI: positions & PnL live | Chat + KPI row + positions table, marked at the executable exit quote | `status`, `positions`, `pnl` |
| Adjust size, frequency, risk appetite, target assets | Rule parser (optional LLM if `OPENAI_API_KEY` is set) | `set size 20`, `trade every 1m`, `set risk low`, `only trade HSK` |

---

## 5. Judging criteria (as published)

The official notices say demo teams are chosen on **completeness**, **technical maturity**, and **innovation**. Using officially recommended products and frameworks can earn **bonus points**. There is no published numeric weight. How we address each:

**Completeness.** Every clause of the Track 1 brief has a working surface in the repo: data, signals, spreads, autonomous loop, risk, chat, and a dashboard. Setup is documented for Windows and Mac/Linux. Gaps are listed in §8 rather than hidden.

**Technical maturity.** Swaps are simulated before send, approvals are exact-amount, slippage and a deadline are on every router call, and the signer refuses any chain other than 133. Stops and marks use the *executable* QuoterV2 exit, not a mid-pool spot. Wallet discovery uses EIP-6963 so Rabby and MetaMask can coexist. Typecheck and `next build` pass.

**Innovation.** The agent is steerable in plain language while the risk engine stays deterministic and inspectable. Spreads are measured at the quote for the actual trade size (fee + impact already in the number), and a pool-vs-reference sanity cap refuses “free money” on a stale testnet pool.

**Bonus (official stack).** Built on **HSK Chain** (testnet 133 for execution, mainnet 177 for read-only HSKSwap prices). Integrates **HSKSwap**-style Uniswap V3 factory, SwapRouter02, and QuoterV2, and the live HSKSwap mainnet WHSK/USDT and WETH/USDT 0.3% pools. Reference prices use HashKey Global’s public API.

### Mainnet-deployment rule (read this)

Official wording: *“Teams selected for the demo must deploy their smart contracts to HSK Chain Mainnet.”* and *“Winning teams must deploy their projects on HSK Chain mainnet to claim a prize.”*

This BUIDL **does not yet deploy a custom contract on mainnet**. It *reads* official HSKSwap contracts on chain 177 and *executes* on testnet 133. If this team is selected to pitch, a mainnet deployment (for example a minimal vault or session guard around the existing HSKSwap router) is required before Demo Day / prize claim. That work is listed as future work and as a checklist item — it is not done.

---

## 6. Architecture

```mermaid
flowchart LR
  subgraph Data
    T[HSK testnet RPC<br/>pool slot0 + QuoterV2]:::c
    M[HSKSwap mainnet RPC<br/>read-only pools]:::c
    R[HashKey Global / Binance<br/>ticker + klines]:::c
  end
  subgraph Worker["agent/worker.ts (npm run agent)"]
    S[Signal engine]
    A[Arbitrage / spread scanner]
    K[Risk engine]
    X[Executor<br/>dry-run or SwapRouter02]
  end
  ST[(JSON store)]
  UI[Dashboard + chat + wallet<br/>localhost:3000]
  T --> S & A
  M --> A
  R --> S & A
  S --> K --> X
  A --> K
  X -->|chain 133 only| T
  X --> ST
  ST --> UI
  UI -->|settings, closes, buys| ST
  classDef c fill:#0f172a,stroke:#22d3ee,color:#e2e8f0
```

---

## 7. Tech stack

| Layer | Choice |
|---|---|
| Chain | HSK Chain testnet (133) execution · mainnet (177) read-only |
| DEX | Uniswap V3-style HSKSwap contracts (SwapRouter02, QuoterV2, factory) |
| Agent | Node worker, TypeScript, viem |
| App | Next.js 15 App Router, React 19, Tailwind |
| Store | JSON files shared by the worker and API routes |
| Wallet | EIP-6963 + injected EIP-1193 (Rabby, MetaMask, …) |
| Chat | Rule parser; optional OpenAI if `OPENAI_API_KEY` is set |
| Reference data | HashKey Global public API, Binance fallback |

No WalletConnect (it needs a cloud project ID). No new packages with postinstall scripts.

---

## 8. On-chain contracts (verified with `npm run check:chain`)

**HSK Chain testnet (execution)** — explorer [testnet-explorer.hskchain.net](https://testnet-explorer.hskchain.net). HSKSwap itself is **not** officially deployed on testnet. These are the stock Uniswap V3 contracts HSKSwap forks, plus mintable test tokens and seeded pools, deployed by the Kedia hackathon project (`ABI/addresses.testnet.json`). Bytecode sizes match HSKSwap mainnet. Sources are listed in the repo README.

| Contract | Address | Explorer |
|---|---|---|
| Factory | `0xBBBa907fF17A369033FFA51FCdcF3d67738E41D9` | [link](https://testnet-explorer.hskchain.net/address/0xBBBa907fF17A369033FFA51FCdcF3d67738E41D9) |
| SwapRouter02 | `0x7Ca4972B9a8b2D882c2D84c3e9217AD1753FfEE6` | [link](https://testnet-explorer.hskchain.net/address/0x7Ca4972B9a8b2D882c2D84c3e9217AD1753FfEE6) |
| QuoterV2 | `0x75B491DC839A13BcEc836E7E8c4305Ed4fD40F68` | [link](https://testnet-explorer.hskchain.net/address/0x75B491DC839A13BcEc836E7E8c4305Ed4fD40F68) |
| Test USDT | `0x9768C04C9bC6297bB97ebc7FdE519018A693Bc86` | [link](https://testnet-explorer.hskchain.net/address/0x9768C04C9bC6297bB97ebc7FdE519018A693Bc86) |
| Test WHSK | `0xb8c7e1f97C2D6C1893B1fEe7D0c42A9468761908` | [link](https://testnet-explorer.hskchain.net/address/0xb8c7e1f97C2D6C1893B1fEe7D0c42A9468761908) |
| Test WETH | `0x1922968E9A8131FEda8bD04c1dD0312A78a0356C` | [link](https://testnet-explorer.hskchain.net/address/0x1922968E9A8131FEda8bD04c1dD0312A78a0356C) |
| WHSK/USDT 0.3% | `0xe65fC10110B3e6f6d252bE49F94e06De3e62718F` | [link](https://testnet-explorer.hskchain.net/address/0xe65fC10110B3e6f6d252bE49F94e06De3e62718F) |
| WETH/USDT 0.3% | `0x17d5A9db9B88424F64314E280e7c5b40954F7242` | [link](https://testnet-explorer.hskchain.net/address/0x17d5A9db9B88424F64314E280e7c5b40954F7242) |

**HSKSwap mainnet (read-only)** — explorer [hsk.blockscout.com](https://hsk.blockscout.com). The agent never signs on chain 177.

| Contract | Address | Explorer |
|---|---|---|
| Factory | `0x972cA9D1662F5e029cD18327D29026532E84c742` | [link](https://hsk.blockscout.com/address/0x972cA9D1662F5e029cD18327D29026532E84c742) |
| SwapRouter02 | `0x2c16f75b95Cf1390c328aB70e2CEE7f4b80bD8F3` | [link](https://hsk.blockscout.com/address/0x2c16f75b95Cf1390c328aB70e2CEE7f4b80bD8F3) |
| QuoterV2 | `0x603f70466fDdbE3F238220B9a74FFF419a2BbFDD` | [link](https://hsk.blockscout.com/address/0x603f70466fDdbE3F238220B9a74FFF419a2BbFDD) |
| WHSK | `0xB210D2120d57b758EE163cFfb43e73728c471Cf1` | [link](https://hsk.blockscout.com/address/0xB210D2120d57b758EE163cFfb43e73728c471Cf1) |
| USDT | `0xF1B50eD67A9e2CC94Ad3c477779E2d4cBfFf9029` | [link](https://hsk.blockscout.com/address/0xF1B50eD67A9e2CC94Ad3c477779E2d4cBfFf9029) |
| WETH | `0xefd4bC9afD210517803f293ABABd701CaeeCdfd0` | [link](https://hsk.blockscout.com/address/0xefd4bC9afD210517803f293ABABd701CaeeCdfd0) |
| WHSK/USDT 0.3% | `0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC` | [link](https://hsk.blockscout.com/address/0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC) |
| WETH/USDT 0.3% | `0xb92b79ed6b370d5cfee2e14b1d0983c258304c16` | [link](https://hsk.blockscout.com/address/0xb92b79ed6b370d5cfee2e14b1d0983c258304c16) |

Agent burner (testnet, unfunded until you use the faucet): copy it from the **Agent wallet** card in the dashboard. Do not commit `.env.local`.

---

## 9. Risk controls (medium preset; low/high in the README)

- Stop-loss 1.5× ATR and take-profit 3× ATR at entry, with a 1% stop floor (round-trip pool fee is already ~0.6%) and target at least 2× the stop. Checked every tick against the **executable sell quote**.
- Max trade $50, max per pair $250, max total exposure $400.
- Max 4 entries/hour; daily loss limit $25 (realized + unrealized) blocks new entries only.
- Slippage 1% (`amountOutMinimum`); price-impact cap; pool-vs-reference sanity cap (default 10%).
- Pause, and a **kill switch** that closes everything and blocks entries until `reset kill` + `resume`.
- `kill`, stop-loss, and take-profit are never blocked by the entry gate.

We do **not** claim live or historical profits. Dry-run is the default. Testnet pools are thinly traded, so stops rarely trigger there unless someone trades the pool.

---

## 10. Honest limitations

- HSKSwap is not officially on testnet. Execution uses a third-party Uniswap V3 deployment (Kedia) with the same bytecode shape as HSKSwap mainnet. Real HSKSwap is read-only on mainnet.
- No custom contract is deployed on mainnet yet. See the official demo/prize rule in §5.
- Live testnet swaps were not completed in the environment that built this pack (faucet needs a person and a captcha). `[TESTNET TX HASH]` must be filled after your first successful swap or fund-the-agent transfer.
- Spot only: a SHORT signal means exit to USDT. Arbitrage executes the DEX leg only (no CEX hedge).
- Optional LLM chat is untested without an API key; the rule parser works without one.
- JSON storage assumes a single worker process.

---

## 11. How to run

Node.js 20+. Dashboard: **http://localhost:3000**. Full commands (Windows and Mac/Linux) are in the project README.

```powershell
# PowerShell — after cloning [GITHUB REPO LINK]
cd hsk-ai-agent
npm install
Copy-Item .env.example .env.local
npm run wallet:new
npm run check:chain
# terminal 1
npm run agent
# terminal 2
npm run dev
# open http://localhost:3000
```

Keep `DRY_RUN=true` until the burner has test HSK from https://faucet.hskchain.net/faucet (paste the copied Agent wallet address; do not type it). Then `npm run faucet:tokens`, set `DRY_RUN=false`, restart the agent, and type `go live` in the chat.

---

## 12. Future work

- If selected to demo: deploy a minimal on-chain risk vault/guard to **HSK Chain mainnet** and point a conservative live path at official HSKSwap (still behind explicit user consent).
- Optional CEX hedge once an exchange API is in scope.
- SQLite/Postgres if more than one worker is needed.
- A hosted demo URL: `[YOUR HOSTED DEMO URL]`.

---

## 13. Links to keep with the BUIDL

- This pack’s demo script: `DEMO_SCRIPT.md`
- Pitch (100 words + X post): `PITCH.md`
- Pre-submit checklist: `CHECKLIST.md`
- Screenshots: `screenshots/`
- Project README (setup, contracts, risk table): in the Git repo
