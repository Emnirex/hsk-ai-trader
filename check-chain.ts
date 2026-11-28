// Verifies every configured address on-chain and prints live pool prices.
import "../lib/loadenv";
import { parseAbi, zeroAddress } from "viem";
import { MAINNET, PAIRS, TESTNET } from "../lib/config";
import { mainnetClient, readPool, testnetClient, quoteExactIn } from "../lib/chain";

const ERC = parseAbi(["function symbol() view returns (string)", "function decimals() view returns (uint8)"]);
const FAC = parseAbi(["function getPool(address,address,uint24) view returns (address)"]);

for (const [net, c, cfg] of [["TESTNET", testnetClient, TESTNET], ["MAINNET (read-only)", mainnetClient, MAINNET]] as const) {
  console.log(`\n== ${net} chainId=${await c.getChainId()} block=${await c.getBlockNumber()}`);
  for (const k of ["factory", "router", "quoter"] as const) {
    const code = await c.getCode({ address: cfg[k] });
    console.log(`${k.padEnd(8)} ${cfg[k]} bytecode=${code ? (code.length - 2) / 2 : 0} bytes ${code && code.length > 2 ? "OK" : "MISSING"}`);
  }
  for (const p of PAIRS) {
    const base = net === "TESTNET" ? p.base : p.mainnetBase, quote = net === "TESTNET" ? p.quote : p.mainnetQuote;
    const pool = net === "TESTNET" ? p.testnetPool : p.mainnetPool;
    const sym = await c.readContract({ address: base.address, abi: ERC, functionName: "symbol" });
    const dec = await c.readContract({ address: base.address, abi: ERC, functionName: "decimals" });
    const fp = await c.readContract({ address: cfg.factory, abi: FAC, functionName: "getPool", args: [base.address, quote.address, p.fee] });
    const st = await readPool(c, pool, base, quote);
    const q = await quoteExactIn(c, cfg.quoter, quote, base, 10, p.fee).catch((e) => ({ amountOutHuman: NaN, err: e.shortMessage }));
    console.log(`${p.id}: base ${sym}/${dec} | pool ${pool} factory-match=${fp.toLowerCase() === pool.toLowerCase()} | spot ${st.price.toPrecision(6)} USDT | QuoterV2 10 USDT -> ${q.amountOutHuman.toPrecision(6)} ${sym}`);
  }
}
