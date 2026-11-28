# Demo video script — HSK AI Agent (2–3 minutes)

Record this after a dry-run tick is on screen and, if you can, after one **live testnet** swap so you can flash the explorer tx. If the live swap is not ready, say so in the last 10 seconds and show a dry-run fill instead — do not invent a mainnet profit number.

**Setup before you hit record**
- Two terminals: `npm run agent` and `npm run dev` (or `npm start`).
- Browser at http://localhost:3000, dark dashboard visible, agent badge showing a recent tick.
- Rabby or MetaMask already added to HSK Chain testnet if you will connect a wallet.
- Chat is empty enough to type. Optional: have the Agent wallet address copied.

Target length: **about 2 minutes 30 seconds**. One take, no background music that drowns the voice.

---

### Shot 1 — Title (0:00–0:12)

**On screen:** Full dashboard (Markets, KPIs, agent running badge).

**Voiceover:** “This is HSK AI Agent, built for Track 1 of the HSK Chain Horizon Hackathon in Seoul. It’s an autonomous trading agent for HSKSwap on HSK Chain — with risk limits you can inspect, and a chat box that actually steers it.”

---

### Shot 2 — Markets and on-chain data (0:12–0:35)

**Click:** Scroll the Markets table. Hover or point at Testnet pool, HSKSwap mainnet, and Reference.

**Voiceover:** “Every few seconds a headless worker — it keeps running if I close this tab — reads the on-chain pool and an executable QuoterV2 quote on testnet, the real HSKSwap pool on mainnet, which is read-only, and HashKey Global as the reference price. So you can see when a testnet pool has drifted, and when official HSKSwap is tight to the market.”

---

### Shot 3 — Signals (0:35–0:55)

**Click:** Scroll to the Signals panel. Point at RSI, EMAs, and the 5m / 15m / 1h / 4h / 1d chips.

**Voiceover:** “Signals use EMA, RSI, MACD, Bollinger, ATR, and volume confirmed by candle colour. At least three of five timeframes have to agree, or the agent stays on WAIT. I’m not forcing a trade just because one indicator blinked.”

---

### Shot 4 — Spreads and risk (0:55–1:20)

**Click:** Arbitrage & spread scanner, then Agent settings (or type `settings` in the chat).

**Voiceover:** “The scanner flags a spread only after fees, gas, and a buffer — and it blocks a gap if the testnet pool is too far from the reference, which is how we avoid trading a stale pool. Risk is explicit: ATR stop-loss and take-profit, a daily loss limit, position caps, and a kill switch. Exits always run; the caps only stop new entries.”

---

### Shot 5 — Chat: steer the agent (1:20–1:50)

**Type, one at a time, and wait for the reply:**
1. `status`
2. `set risk low`
3. `set size 20`
4. `trade every 1m`
5. `only trade HSK`
6. `pnl` (or `positions` if a paper fill is already open)

**Voiceover:** “The brief asked for a conversational interface. I can check positions and PnL, and change risk appetite, size, frequency, and which assets it may trade — in plain language. Under the hood that’s a rule parser, so the limits stay deterministic.”

---

### Shot 6 — A fill, dry-run or live (1:50–2:15)

**If you already have a funded testnet wallet and `go live` is on:**
- Connect Rabby (or MetaMask) in the header, confirm HSK testnet.
- Either let the agent take a tiny allowed trade, or use **Manual swap** for a small test USDT amount.
- Click the explorer link. Paste `[TESTNET TX HASH]` into your submission later.

**If not live yet (honest path):**
- Type `buy $20 of WHSK`. Wait for the next agent tick.
- Open **Trade log** and **Open positions**. Point at mode `DRY`, the stop, and the target.
- Optional: type `kill`, show the close, then `reset kill` and `resume`.

**Voiceover (live):** “This swap is signed on HSK testnet, chain 133, through SwapRouter02, with slippage and a deadline. Here’s the transaction on the explorer.”

**Voiceover (dry-run):** “This fill is dry-run: same quote the router would give, recorded against paper USDT, no transaction sent. Live mode stays off until the burner has test HSK and I type ‘go live’. I won’t claim a profit I haven’t made on-chain.”

---

### Shot 7 — Wallet and agent address (2:15–2:25)

**Click:** Agent wallet card → **Copy address**. Briefly show Fund the agent.

**Voiceover:** “The agent has its own burner. Copy this address for the faucet — don’t type it. I can also fund it from Rabby in one click.”

---

### Shot 8 — Close (2:25–2:35)

**On screen:** Dashboard wide shot, or the GitHub repo once it exists.

**Voiceover:** “Code and setup are in the Git repo linked on the BUIDL. Thanks — I’m [YOUR NAME], @emnirex, region lead at Hertzflow Africa.”

---

## Recording tips

- 1920×1080, browser zoom 100%, hide bookmarks. Cursor visible.
- Do not scroll so fast the Markets figures are unreadable.
- If a command is typo’d, keep rolling and re-type; it is better than a hard cut that hides a failure.
- After the upload, paste the link into `SUBMISSION.md` as `[YOUR DEMO VIDEO LINK]` and onto the DoraHacks form.
