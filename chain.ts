// On-chain reads (both networks) and swap execution (TESTNET ONLY).
import {
  createPublicClient, createWalletClient, http, parseAbi, defineChain, encodeFunctionData,
  formatUnits, parseUnits, type Address, type PublicClient, type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { MAINNET, TESTNET, type PairConfig, type TokenInfo } from "./config";

export const hskTestnet = defineChain({
  id: 133, name: "HSK Chain Testnet", nativeCurrency: { name: "HSK", symbol: "HSK", decimals: 18 },
  rpcUrls: { default: { http: [TESTNET.rpc] } }, blockExplorers: { default: { name: "Blockscout", url: TESTNET.explorer } }, testnet: true,
});
export const hskMainnet = defineChain({
  id: 177, name: "HSK Chain", nativeCurrency: { name: "HSK", symbol: "HSK", decimals: 18 },
  rpcUrls: { default: { http: [MAINNET.rpc] } },
});

export const testnetClient = createPublicClient({ chain: hskTestnet, transport: http(TESTNET.rpc, { timeout: 15000, retryCount: 2 }) }) as PublicClient;
export const mainnetClient = createPublicClient({ chain: hskMainnet, transport: http(MAINNET.rpc, { timeout: 15000, retryCount: 2 }) }) as PublicClient;

export const POOL_ABI = parseAbi([
  "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16, uint16, uint16, uint8, bool)",
  "function token0() view returns (address)",
  "function liquidity() view returns (uint128)",
]);
export const ERC20_ABI = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function faucet()",
]);
export const QUOTER_ABI = parseAbi([
  "function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96) params) returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)",
]);
export const ROUTER_ABI = parseAbi([
  "function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96) params) payable returns (uint256 amountOut)",
  "function multicall(uint256 deadline, bytes[] data) payable returns (bytes[])",
]);

export type PoolState = { pool: Address; price: number; tick: number; liquidity: string; block: string };

/** Spot price of base in quote units from slot0 (Uniswap V3 math). */
export async function readPool(client: PublicClient, pool: Address, base: TokenInfo, quote: TokenInfo): Promise<PoolState> {
  const [slot0, token0, liq, block] = await Promise.all([
    client.readContract({ address: pool, abi: POOL_ABI, functionName: "slot0" }),
    client.readContract({ address: pool, abi: POOL_ABI, functionName: "token0" }),
    client.readContract({ address: pool, abi: POOL_ABI, functionName: "liquidity" }),
    client.getBlockNumber(),
  ]);
  const sqrt = Number(slot0[0]) / 2 ** 96;
  const raw = sqrt * sqrt; // token1 raw per token0 raw
  const baseIs0 = token0.toLowerCase() === base.address.toLowerCase();
  const p0in1 = raw * 10 ** (baseIs0 ? base.decimals - quote.decimals : quote.decimals - base.decimals);
  const price = baseIs0 ? p0in1 : 1 / p0in1;
  return { pool, price, tick: Number(slot0[1]), liquidity: liq.toString(), block: block.toString() };
}

export async function quoteExactIn(client: PublicClient, quoter: Address, tokenIn: TokenInfo, tokenOut: TokenInfo, amountIn: number, fee: number) {
  const amt = parseUnits(amountIn.toFixed(tokenIn.decimals), tokenIn.decimals);
  const { result } = await client.simulateContract({
    address: quoter, abi: QUOTER_ABI, functionName: "quoteExactInputSingle",
    args: [{ tokenIn: tokenIn.address, tokenOut: tokenOut.address, amountIn: amt, fee, sqrtPriceLimitX96: 0n }],
  });
  return { amountIn: amt, amountOut: result[0], amountOutHuman: Number(formatUnits(result[0], tokenOut.decimals)), gasEstimate: Number(result[3]) };
}

export async function gasCostHsk(units: number): Promise<number> {
  const gp = await testnetClient.getGasPrice();
  return Number(formatUnits(gp * BigInt(units), 18));
}

// ---------------------------------------------------------------- wallet / execution

export function walletAddress(): Address | null {
  const pk = process.env.PRIVATE_KEY?.trim();
  if (!pk) return null;
  try { return privateKeyToAccount((pk.startsWith("0x") ? pk : `0x${pk}`) as Hex).address; } catch { return null; }
}

function walletClient() {
  const pk = process.env.PRIVATE_KEY?.trim();
  if (!pk) throw new Error("PRIVATE_KEY not set");
  const account = privateKeyToAccount((pk.startsWith("0x") ? pk : `0x${pk}`) as Hex);
  return createWalletClient({ account, chain: hskTestnet, transport: http(TESTNET.rpc) });
}

/** Safety rail: refuse to sign anything unless the RPC really is chain 133. */
export async function assertTestnet() {
  const id = await testnetClient.getChainId();
  if (id !== 133) throw new Error(`Refusing to trade: RPC chainId ${id} is not HSK testnet (133)`);
}

export async function balances(owner: Address, tokens: TokenInfo[]) {
  const native = Number(formatUnits(await testnetClient.getBalance({ address: owner }), 18));
  const out: Record<string, number> = { HSK: native };
  for (const t of tokens) {
    const b = await testnetClient.readContract({ address: t.address, abi: ERC20_ABI, functionName: "balanceOf", args: [owner] });
    out[t.symbol] = Number(formatUnits(b, t.decimals));
  }
  return out;
}

/**
 * Live swap on testnet: approve exact amount if needed -> QuoterV2 quote -> minOut from slippage ->
 * SwapRouter02.multicall(deadline, [exactInputSingle]) so the tx reverts after the deadline.
 * The tx is simulated before it is sent.
 */
export async function executeSwap(pair: PairConfig, tokenIn: TokenInfo, tokenOut: TokenInfo, amountIn: number, slippageBps: number, deadlineSec = 120) {
  await assertTestnet();
  const wc = walletClient();
  const me = wc.account.address;
  const q = await quoteExactIn(testnetClient, TESTNET.quoter, tokenIn, tokenOut, amountIn, pair.fee);
  const minOut = (q.amountOut * BigInt(10_000 - slippageBps)) / 10_000n;
  const allowance = await testnetClient.readContract({ address: tokenIn.address, abi: ERC20_ABI, functionName: "allowance", args: [me, TESTNET.router] });
  if (allowance < q.amountIn) {
    const h = await wc.writeContract({ address: tokenIn.address, abi: ERC20_ABI, functionName: "approve", args: [TESTNET.router, q.amountIn] });
    await testnetClient.waitForTransactionReceipt({ hash: h });
  }
  const inner = encodeFunctionData({
    abi: ROUTER_ABI, functionName: "exactInputSingle",
    args: [{ tokenIn: tokenIn.address, tokenOut: tokenOut.address, fee: pair.fee, recipient: me, amountIn: q.amountIn, amountOutMinimum: minOut, sqrtPriceLimitX96: 0n }],
  });
  const deadline = BigInt(Math.floor(Date.now() / 1000) + deadlineSec);
  const { request } = await testnetClient.simulateContract({ account: wc.account, address: TESTNET.router, abi: ROUTER_ABI, functionName: "multicall", args: [deadline, [inner]] });
  const before = await testnetClient.readContract({ address: tokenOut.address, abi: ERC20_ABI, functionName: "balanceOf", args: [me] });
  const hash = await wc.writeContract(request);
  const rc = await testnetClient.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`swap reverted ${hash}`);
  const after = await testnetClient.readContract({ address: tokenOut.address, abi: ERC20_ABI, functionName: "balanceOf", args: [me] });
  return {
    hash, quotedOut: q.amountOutHuman, minOut: Number(formatUnits(minOut, tokenOut.decimals)),
    received: Number(formatUnits(after - before, tokenOut.decimals)), gasUsed: Number(rc.gasUsed),
    gasHsk: Number(formatUnits(rc.gasUsed * rc.effectiveGasPrice, 18)),
  };
}
