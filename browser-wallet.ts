// Client-safe helpers for injected EIP-1193 wallets (Rabby, MetaMask, and others).
// Do not import lib/chain.ts or lib/config.ts from here: those read process.env / a burner key.
import {
  createPublicClient, createWalletClient, custom, defineChain, encodeFunctionData,
  formatUnits, http, parseAbi, parseUnits, type Address, type Hex,
} from "viem";

export const HSK_TESTNET_ID = 133;
export const HSK_TESTNET_HEX = "0x85"; // 133

export type TokenInfo = { symbol: string; address: Address; decimals: number };
export type PairInfo = { id: string; fee: number; base: TokenInfo; quote: TokenInfo };

export type EthereumProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<any>;
  on?: (event: string, handler: (...args: any[]) => void) => void;
  removeListener?: (event: string, handler: (...args: any[]) => void) => void;
  providers?: EthereumProvider[];
  isMetaMask?: boolean;
  isRabby?: boolean;
  isOkxWallet?: boolean;
  isOKExWallet?: boolean;
  isCoinbaseWallet?: boolean;
  isBraveWallet?: boolean;
};

declare global {
  interface Window { ethereum?: EthereumProvider; }
}

export const ERC20_ABI = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function transfer(address,uint256) returns (bool)",
]);
export const QUOTER_ABI = parseAbi([
  "function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96) params) returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)",
]);
export const ROUTER_ABI = parseAbi([
  "function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96) params) payable returns (uint256 amountOut)",
  "function multicall(uint256 deadline, bytes[] data) payable returns (bytes[])",
]);

export type WalletInfo = { uuid: string; name: string; icon: string; rdns: string };
export type DiscoveredWallet = { info: WalletInfo; provider: EthereumProvider };

export const WALLET_RDNS_KEY = "hsk-ai-agent.wallet.rdns";

export function lastWalletRdns(): string | null {
  try { return localStorage.getItem(WALLET_RDNS_KEY); } catch { return null; }
}
export function rememberWalletRdns(rdns: string) {
  try { localStorage.setItem(WALLET_RDNS_KEY, rdns); } catch { /* private mode */ }
}

function guessName(p: EthereumProvider): string {
  // Check Rabby before isMetaMask — Rabby used to set isMetaMask for compatibility.
  if (p.isRabby) return "Rabby";
  if (p.isOkxWallet || p.isOKExWallet) return "OKX Wallet";
  if (p.isCoinbaseWallet) return "Coinbase Wallet";
  if (p.isBraveWallet) return "Brave Wallet";
  if (p.isMetaMask) return "MetaMask";
  return "Injected wallet";
}
function guessRdns(p: EthereumProvider, i: number): string {
  if (p.isRabby) return "io.rabby";
  if (p.isOkxWallet || p.isOKExWallet) return "com.okex.wallet";
  if (p.isCoinbaseWallet) return "com.coinbase.wallet";
  if (p.isBraveWallet) return "com.brave.wallet";
  if (p.isMetaMask) return "io.metamask";
  return `legacy.injected.${i}`;
}

function legacyWallets(): DiscoveredWallet[] {
  const eth = window.ethereum;
  if (!eth) return [];
  const list = Array.isArray(eth.providers) && eth.providers.length ? eth.providers : [eth];
  const out: DiscoveredWallet[] = [];
  list.forEach((p, i) => {
    if (out.some((w) => w.provider === p)) return;
    const rdns = guessRdns(p, i);
    out.push({ info: { uuid: `legacy-${rdns}`, name: guessName(p), icon: "", rdns }, provider: p });
  });
  return out;
}

export function sortWallets(list: DiscoveredWallet[]): DiscoveredWallet[] {
  const last = lastWalletRdns();
  return [...list].sort((a, b) => {
    if (last && a.info.rdns === last) return -1;
    if (last && b.info.rdns === last) return 1;
    const score = (w: DiscoveredWallet) => (w.info.rdns.includes("rabby") || w.provider.isRabby ? 0 : 1);
    if (score(a) !== score(b)) return score(a) - score(b);
    return a.info.name.localeCompare(b.info.name);
  });
}

/** Listen for EIP-6963 announcements; fall back to window.ethereum / ethereum.providers. Never prefers MetaMask over Rabby. */
export function subscribeWallets(cb: (wallets: DiscoveredWallet[]) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const map = new Map<string, DiscoveredWallet>();
  const emit = () => cb(sortWallets([...map.values()]));
  const onAnnounce = (event: Event) => {
    const detail = (event as CustomEvent).detail as { info?: WalletInfo; provider?: EthereumProvider } | undefined;
    if (!detail?.info?.rdns || !detail.provider) return;
    map.set(detail.info.rdns, { info: detail.info, provider: detail.provider });
    emit();
  };
  window.addEventListener("eip6963:announceProvider", onAnnounce);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  if (map.size === 0) for (const w of legacyWallets()) map.set(w.info.rdns, w);
  emit();
  return () => window.removeEventListener("eip6963:announceProvider", onAnnounce);
}

export function pickDefaultWallet(wallets: DiscoveredWallet[]): DiscoveredWallet | null {
  if (!wallets.length) return null;
  const last = lastWalletRdns();
  if (last) {
    const hit = wallets.find((w) => w.info.rdns === last);
    if (hit) return hit;
  }
  if (wallets.length === 1) return wallets[0];
  const rabby = wallets.find((w) => w.info.rdns.includes("rabby") || w.provider.isRabby);
  if (rabby) return rabby;
  // Page-default injected provider, if it was announced / listed — do not force MetaMask.
  const injected = window.ethereum;
  if (injected) {
    const match = wallets.find((w) => w.provider === injected);
    if (match) return match;
  }
  return wallets[0];
}

/** @deprecated use subscribeWallets + pickDefaultWallet. Kept as a sync snapshot for one-off calls. */
export function getInjected(): EthereumProvider | null {
  if (typeof window === "undefined") return null;
  const map = new Map<string, DiscoveredWallet>();
  const onAnnounce = (event: Event) => {
    const detail = (event as CustomEvent).detail as { info?: WalletInfo; provider?: EthereumProvider } | undefined;
    if (detail?.info?.rdns && detail.provider) map.set(detail.info.rdns, { info: detail.info, provider: detail.provider });
  };
  window.addEventListener("eip6963:announceProvider", onAnnounce);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  window.removeEventListener("eip6963:announceProvider", onAnnounce);
  const list = sortWallets(map.size ? [...map.values()] : legacyWallets());
  return pickDefaultWallet(list)?.provider ?? null;
}

export const walletError = (e: unknown) => {
  const err = e as { shortMessage?: string; message?: string; code?: number };
  if (err?.code === 4001) return "Request rejected in the wallet.";
  return err?.shortMessage || err?.message || "Wallet request failed.";
};

export function testnetChain(rpc: string, explorer: string) {
  return defineChain({
    id: HSK_TESTNET_ID,
    name: "HSK Chain Testnet",
    nativeCurrency: { name: "HSK", symbol: "HSK", decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
    blockExplorers: { default: { name: "Blockscout", url: explorer } },
    testnet: true,
  });
}

export function addChainParams(rpc: string, explorer: string) {
  return {
    chainId: HSK_TESTNET_HEX,
    chainName: "HSK Chain Testnet",
    nativeCurrency: { name: "HSK", symbol: "HSK", decimals: 18 },
    rpcUrls: [rpc],
    blockExplorerUrls: [explorer],
  };
}

export async function readChainId(provider: EthereumProvider): Promise<number> {
  const hex = await provider.request({ method: "eth_chainId" });
  return Number.parseInt(hex, 16);
}

/** Switch the wallet to HSK Chain testnet, adding the chain if the wallet doesn't have it yet. */
export async function ensureTestnet(provider: EthereumProvider, rpc: string, explorer: string) {
  const current = await readChainId(provider);
  if (current === HSK_TESTNET_ID) return;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: HSK_TESTNET_HEX }] });
  } catch (e: any) {
    const code = e?.code ?? e?.data?.originalError?.code;
    if (code === 4902 || /unrecognized chain/i.test(String(e?.message ?? ""))) {
      await provider.request({ method: "wallet_addEthereumChain", params: [addChainParams(rpc, explorer)] });
      await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: HSK_TESTNET_HEX }] });
    } else {
      throw e;
    }
  }
  const after = await readChainId(provider);
  if (after !== HSK_TESTNET_ID) throw new Error("Please switch the wallet to HSK Chain Testnet (chain 133). The agent refuses any other network.");
}

export async function requestAccounts(provider: EthereumProvider): Promise<Address[]> {
  const accounts: string[] = await provider.request({ method: "eth_requestAccounts" });
  return accounts.filter((a) => /^0x[0-9a-fA-F]{40}$/.test(a)) as Address[];
}

export async function tryRevoke(provider: EthereumProvider) {
  try { await provider.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] }); } catch { /* not all wallets support this */ }
}

export function publicClient(rpc: string) {
  return createPublicClient({ chain: testnetChain(rpc, ""), transport: http(rpc, { timeout: 15_000 }) });
}

export function walletClient(provider: EthereumProvider, account: Address, rpc: string, explorer: string) {
  return createWalletClient({ account, chain: testnetChain(rpc, explorer), transport: custom(provider) });
}

export async function readBalances(rpc: string, owner: Address, tokens: TokenInfo[]) {
  const c = publicClient(rpc);
  const native = Number(formatUnits(await c.getBalance({ address: owner }), 18));
  const out: Record<string, number> = { HSK: native };
  for (const t of tokens) {
    const raw = await c.readContract({ address: t.address, abi: ERC20_ABI, functionName: "balanceOf", args: [owner] });
    out[t.symbol] = Number(formatUnits(raw, t.decimals));
  }
  return out;
}

export async function quoteSwap(rpc: string, quoter: Address, tokenIn: TokenInfo, tokenOut: TokenInfo, amountIn: number, fee: number) {
  if (!(amountIn > 0) || !Number.isFinite(amountIn)) throw new Error("Enter a positive amount.");
  const c = publicClient(rpc);
  const amt = parseUnits(amountIn.toFixed(tokenIn.decimals), tokenIn.decimals);
  const { result } = await c.simulateContract({
    address: quoter, abi: QUOTER_ABI, functionName: "quoteExactInputSingle",
    args: [{ tokenIn: tokenIn.address, tokenOut: tokenOut.address, amountIn: amt, fee, sqrtPriceLimitX96: 0n }],
  });
  return { amountIn: amt, amountOut: result[0], amountOutHuman: Number(formatUnits(result[0], tokenOut.decimals)) };
}

export async function executeWalletSwap(opts: {
  provider: EthereumProvider; account: Address; rpc: string; explorer: string;
  router: Address; quoter: Address; tokenIn: TokenInfo; tokenOut: TokenInfo;
  amountIn: number; fee: number; slippageBps: number; deadlineSec?: number;
}) {
  const { provider, account, rpc, explorer, router, quoter, tokenIn, tokenOut, amountIn, fee, slippageBps } = opts;
  await ensureTestnet(provider, rpc, explorer);
  const chainId = await readChainId(provider);
  if (chainId !== HSK_TESTNET_ID) throw new Error(`Refusing to swap: wallet is on chain ${chainId}, not HSK testnet (133).`);

  const pub = publicClient(rpc);
  const wc = walletClient(provider, account, rpc, explorer);
  const q = await quoteSwap(rpc, quoter, tokenIn, tokenOut, amountIn, fee);
  const minOut = (q.amountOut * BigInt(10_000 - slippageBps)) / 10_000n;

  const allowance = await pub.readContract({ address: tokenIn.address, abi: ERC20_ABI, functionName: "allowance", args: [account, router] });
  if (allowance < q.amountIn) {
    const { request } = await pub.simulateContract({ account, address: tokenIn.address, abi: ERC20_ABI, functionName: "approve", args: [router, q.amountIn] });
    const ah = await wc.writeContract(request);
    const ar = await pub.waitForTransactionReceipt({ hash: ah });
    if (ar.status !== "success") throw new Error(`Approval reverted: ${ah}`);
  }

  const inner = encodeFunctionData({
    abi: ROUTER_ABI, functionName: "exactInputSingle",
    args: [{ tokenIn: tokenIn.address, tokenOut: tokenOut.address, fee, recipient: account, amountIn: q.amountIn, amountOutMinimum: minOut, sqrtPriceLimitX96: 0n }],
  });
  const deadline = BigInt(Math.floor(Date.now() / 1000) + (opts.deadlineSec ?? 120));
  const { request } = await pub.simulateContract({ account, address: router, abi: ROUTER_ABI, functionName: "multicall", args: [deadline, [inner]] });
  const before = await pub.readContract({ address: tokenOut.address, abi: ERC20_ABI, functionName: "balanceOf", args: [account] });
  const hash = await wc.writeContract(request);
  const rc = await pub.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`Swap reverted: ${hash}`);
  const after = await pub.readContract({ address: tokenOut.address, abi: ERC20_ABI, functionName: "balanceOf", args: [account] });
  return {
    hash,
    quotedOut: q.amountOutHuman,
    minOut: Number(formatUnits(minOut, tokenOut.decimals)),
    received: Number(formatUnits(after - before, tokenOut.decimals)),
  };
}

export async function sendNativeHsk(opts: { provider: EthereumProvider; account: Address; rpc: string; explorer: string; to: Address; amount: number }) {
  const { provider, account, rpc, explorer, to, amount } = opts;
  if (!(amount > 0)) throw new Error("Enter a positive HSK amount.");
  await ensureTestnet(provider, rpc, explorer);
  if ((await readChainId(provider)) !== HSK_TESTNET_ID) throw new Error("Refusing to send: wallet is not on HSK testnet (133).");
  const wc = walletClient(provider, account, rpc, explorer);
  const hash = await wc.sendTransaction({ to, value: parseUnits(amount.toFixed(18), 18), account, chain: testnetChain(rpc, explorer) });
  const rc = await publicClient(rpc).waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`Transfer reverted: ${hash}`);
  return hash;
}

export async function sendErc20(opts: { provider: EthereumProvider; account: Address; rpc: string; explorer: string; token: TokenInfo; to: Address; amount: number }) {
  const { provider, account, rpc, explorer, token, to, amount } = opts;
  if (!(amount > 0)) throw new Error(`Enter a positive ${token.symbol} amount.`);
  await ensureTestnet(provider, rpc, explorer);
  if ((await readChainId(provider)) !== HSK_TESTNET_ID) throw new Error("Refusing to send: wallet is not on HSK testnet (133).");
  const pub = publicClient(rpc);
  const wc = walletClient(provider, account, rpc, explorer);
  const raw = parseUnits(amount.toFixed(token.decimals), token.decimals);
  const { request } = await pub.simulateContract({ account, address: token.address, abi: ERC20_ABI, functionName: "transfer", args: [to, raw] });
  const hash = await wc.writeContract(request);
  const rc = await pub.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`Transfer reverted: ${hash}`);
  return hash as Hex;
}
