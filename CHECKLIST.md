# Pre-submission checklist

**Event:** [HSK Chain Horizon Hackathon · Seoul](https://dorahacks.io/hackathon/hskchainseoul/detail)  
**Submit at:** https://dorahacks.io/hackathon/hskchainseoul/detail (create / apply a BUIDL on DoraHacks)  
**Hard deadline:** **Thursday 3 December 2026, 05:00 WAT (Lagos)**  
  Official clock: 3 December 2026, 13:00 KST (UTC+9) / 12:00 SGT (UTC+8) / 04:00 UTC.  
  Registration and project submission close together. Late entries are rejected.  
**Then:** 4 Dec — demo team + pitch schedule announced · 5 Dec — Demo Day in Seoul · 6 Dec — winners announced.

Do the work in this order. Tick items only when they are actually done.

---

## A. Proof on-chain (do this first if you can)

- [ ] Fund the **agent burner** with test HSK at https://faucet.hskchain.net/faucet. Use the dashboard **Copy address** button; do not type the address (that is a common “invalid wallet address” error).
- [ ] Run `npm run faucet:tokens` for test USDT / WHSK / WETH, or use **Fund the agent** from Rabby / MetaMask.
- [ ] One **live testnet** swap or transfer, then save the explorer link:
  - Tx hash: `[TESTNET TX HASH]`
  - Link: `https://testnet-explorer.hskchain.net/tx/[TESTNET TX HASH]`
- [ ] Paste that hash into `SUBMISSION.md` and the DoraHacks description.
- [ ] Know the official mainnet rule: *teams selected for the demo must deploy their smart contracts to HSK Chain Mainnet*, and *winning teams must deploy on mainnet to claim a prize*. This repo does **not** deploy a custom mainnet contract yet. If you get a demo slot, plan that deploy before 5 Dec (and before claiming a prize). Optional note in the BUIDL: you already *read* official HSKSwap contracts on chain 177.

## B. GitHub repo (no secrets)

- [ ] `.gitignore` includes `.env.local` and `.env*.local` (it already does — still verify).
- [ ] Run the PowerShell commands in §F below. Confirm `git status` does **not** list `.env.local`.
- [ ] Repo is public. Link: `[GITHUB REPO LINK]`
- [ ] README in the repo is the project README (setup for Windows and Mac/Linux).

## C. Demo video

- [ ] Record 2–3 minutes from `DEMO_SCRIPT.md`.
- [ ] Upload (YouTube unlisted, Loom, or similar). Link: `[YOUR DEMO VIDEO LINK]`
- [ ] Video actually plays in a private window.

## D. DoraHacks BUIDL

- [ ] DoraHacks account (GitHub login is useful for judges).
- [ ] **Create a new BUIDL** and fill it from `SUBMISSION.md` §1 (name, one-liner, description, Git, video, track **AI Agent Trading**).
- [ ] Add screenshots from `screenshots/`.
- [ ] Team and contact details (`[YOUR EMAIL]`, `[YOUR TELEGRAM]`) are real — organizers contact demo teams that way on 4 Dec.
- [ ] Apply that BUIDL to **HSK Chain Horizon Hackathon · Seoul** before **05:00 WAT on 3 Dec 2026**.
- [ ] After submit, wait for organizer approval; it is not public in the showcase until then. Do not assume the upload alone is enough.

## E. Pitch and social (optional but useful)

- [ ] 100-word pitch in `PITCH.md` (for the form or Demo Day).
- [ ] X post in `PITCH.md` (273 characters). Demo and repo links go in a reply.
- [ ] If you can be in Seoul on 5 Dec, say so in the BUIDL or registration (in-person pitches get priority). If you present online, you must attend at the assigned time.

## F. Exact Git commands (Windows PowerShell)

Run these in the project folder (`hsk-ai-agent`), not inside `node_modules`. Replace `YOUR_GITHUB_USERNAME` and `YOUR_REPO` (for example `hsk-ai-agent`). Do **not** put a private key in any commit message or README.

```powershell
cd path\to\hsk-ai-agent

# 1. Confirm the ignore rules (these must print a matching line, not nothing)
Select-String -Path .gitignore -Pattern "^\.env\.local"
git init
git check-ignore -v .env.local
# Expected: a line like  .gitignore:<line>: .env.local    .env.local
git check-ignore -v .env
# Also ignored: node_modules, .next, data\*.json

# 2. First commit — inspect the staged list before you commit
git add .
git status
# If .env.local appears under "Changes to be committed", stop. Run:
#   git reset .env.local
#   notepad .gitignore
# and fix it. Never force-add a secret.

git commit -m "Initial commit: HSK AI Agent for HSK Chain Horizon Hackathon Seoul"

# 3a. If GitHub CLI (gh) is installed and you are logged in:
gh repo create YOUR_REPO --public --source=. --remote=origin --push

# 3b. If you do not have gh: create an empty public repo on github.com
#     (no README, no .gitignore), then:
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/YOUR_REPO.git
git branch -M main
git push -u origin main
```

To verify again after the push:

```powershell
git ls-files .env.local
# Must print nothing.
```

If `git` is not found, install [Git for Windows](https://git-scm.com/download/win) and reopen PowerShell.

## G. Final hour

- [ ] Deadline in your calendar as **3 Dec 2026, 05:00 WAT**, with a reminder the evening before.
- [ ] All `[YOUR …]` and `[GITHUB REPO LINK]` / `[YOUR DEMO VIDEO LINK]` / `[TESTNET TX HASH]` placeholders in the live BUIDL are gone (or clearly marked “pending” only if still true).
- [ ] You have not paid anyone for “registration” or “review” — official communications are free, via listed channels only.
