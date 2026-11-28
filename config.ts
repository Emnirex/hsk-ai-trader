import type { Address } from "viem";

/**
 * Network + contract configuration.
 *
 * Every address below was checked on-chain (bytecode present, token symbol/decimals,
 * factory.getPool() returns the pool) by `npm run check:chain`. Sources are in README.md.
 *
 * TESTNET (chain 133): HSKSwap itself is NOT deployed on HSK Chain testnet. The router,
 * quoter, factory, pools and test tokens below are the stock Uniswap V3 contracts that
 * HSKSwap forks, deployed on testnet by the Kedia hackathon project
 * (github.com/AAYUSH-GUPTA-coder/Kedia, ABI/addresses.testnet.json). Same bytecode size as
 * the HSKSwap mainnet contracts. Override any of them with env vars.
 *
 * MAINNET (chain 177): real HSKSwap contracts. Used READ-ONLY for price signals. The agent
 * never signs a transaction on mainnet (see assertTestnet in lib/chain.ts).
 */

const env = (k: string, d: string) => (process.env[k] && process.env[k]!.trim() !== "" ? process.env[k]!.trim() : d);
const addr = (k: string, d: string) => env(k, d) as Address;

export type TokenInfo = { symbol: string; address: Address; decimals: number };
export type PairConfig = {
  id: string; // e.g. "WHSK/USDT"
  base: TokenInfo;
  quote: TokenInfo; // always the USD stable
  fee: number; // V3 fee tier, 3000 = 0.30%
  testnetPool: Address;
  mainnetBase: TokenInfo;
  mainnetQuote: TokenInfo;
  mainnetPool: Address;
  refSymbol: string; // CEX reference symbol (HashKey Global / Binance)
};

export const TESTNET = {
  chainId: 133,
  name: "HSK Chain Testnet",
  rpc: env("TESTNET_RPC_URL", "https://testnet.hsk.xyz"),
  explorer: env("TESTNET_EXPLORER", "https://testnet-explorer.hskchain.net"),
  faucet: "https://faucet.hskchain.net/faucet",
  factory: addr("TESTNET_V3_FACTORY", "0xBBBa907fF17A369033FFA51FCdcF3d67738E41D9"),
  router: addr("TESTNET_SWAP_ROUTER02", "0x7Ca4972B9a8b2D882c2D84c3e9217AD1753FfEE6"),
  quoter: addr("TESTNET_QUOTER_V2", "0x75B491DC839A13BcEc836E7E8c4305Ed4fD40F68"),
};

export const MAINNET = {
  chainId: 177,
  name: "HSK Chain Mainnet (read-only)",
  rpc: env("MAINNET_RPC_URL", "https://mainnet.hsk.xyz"),
  explorer: "https://hsk.blockscout.com",
  factory: addr("MAINNET_HSKSWAP_FACTORY", "0x972cA9D1662F5e029cD18327D29026532E84c742"),
  router: addr("MAINNET_HSKSWAP_ROUTER02", "0x2c16f75b95Cf1390c328aB70e2CEE7f4b80bD8F3"),
  quoter: addr("MAINNET_HSKSWAP_QUOTER_V2", "0x603f70466fDdbE3F238220B9a74FFF419a2BbFDD"),
};

const T = {
  USDT: { symbol: "USDT", address: addr("TESTNET_USDT", "0x9768C04C9bC6297bB97ebc7FdE519018A693Bc86"), decimals: 6 },
  WHSK: { symbol: "WHSK", address: addr("TESTNET_WHSK", "0xb8c7e1f97C2D6C1893B1fEe7D0c42A9468761908"), decimals: 18 },
  WETH: { symbol: "WETH", address: addr("TESTNET_WETH", "0x1922968E9A8131FEda8bD04c1dD0312A78a0356C"), decimals: 18 },
} satisfies Record<string, TokenInfo>;

const M = {
  USDT: { symbol: "USDT", address: "0xF1B50eD67A9e2CC94Ad3c477779E2d4cBfFf9029" as Address, decimals: 6 },
  WHSK: { symbol: "WHSK", address: "0xB210D2120d57b758EE163cFfb43e73728c471Cf1" as Address, decimals: 18 },
  WETH: { symbol: "WETH", address: "0xefd4bC9afD210517803f293ABABd701CaeeCdfd0" as Address, decimals: 18 },
} satisfies Record<string, TokenInfo>;

export const TOKENS = T;

export const PAIRS: PairConfig[] = [
  {
    id: "WHSK/USDT",
    base: T.WHSK,
    quote: T.USDT,
    fee: 3000,
    testnetPool: addr("TESTNET_POOL_WHSK_USDT", "0xe65fC10110B3e6f6d252bE49F94e06De3e62718F"),
    mainnetBase: M.WHSK,
    mainnetQuote: M.USDT,
    mainnetPool: "0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC",
    refSymbol: "HSKUSDT",
  },
  {
    id: "WETH/USDT",
    base: T.WETH,
    quote: T.USDT,
    fee: 3000,
    testnetPool: addr("TESTNET_POOL_WETH_USDT", "0x17d5A9db9B88424F64314E280e7c5b40954F7242"),
    mainnetBase: M.WETH,
    mainnetQuote: M.USDT,
    mainnetPool: "0xb92b79ed6b370d5cfee2e14b1d0983c258304c16",
    refSymbol: "ETHUSDT",
  },
];

export const APP = {
  dataDir: env("DATA_DIR", "data"),
  /** Hard env switch. Live trading needs BOTH this = "false" AND the chat command "go live". */
  envDryRun: env("DRY_RUN", "true").toLowerCase() !== "false",
  startPaperUsdt: Number(env("DRY_RUN_START_USDT", "1000")),
  hashkeyApi: env("HASHKEY_API", "https://api-glb.hashkey.com"),
  binanceApis: env("BINANCE_APIS", "https://api.binance.com,https://data-api.binance.vision").split(",").map((s) => s.trim()),
  minGasHsk: Number(env("MIN_GAS_HSK", "0.01")),
  swapGasUnits: Number(env("SWAP_GAS_UNITS", "180000")),
  openaiKey: env("OPENAI_API_KEY", ""),
  openaiModel: env("OPENAI_MODEL", "gpt-4o-mini"),
};
