// After the burner has test HSK for gas: claims test USDT/WHSK/WETH from the TestToken faucet()
// on the testnet tokens (Kedia deployment). Simulates first; testnet only.
import "../lib/loadenv";
import { createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { TOKENS } from "../lib/config";
import { ERC20_ABI, assertTestnet, balances, hskTestnet, testnetClient } from "../lib/chain";

await assertTestnet();
const pk = process.env.PRIVATE_KEY as Hex;
if (!pk) throw new Error("PRIVATE_KEY missing: run npm run wallet:new");
const account = privateKeyToAccount(pk);
const wc = createWalletClient({ account, chain: hskTestnet, transport: http() });
console.log("Before:", await balances(account.address, Object.values(TOKENS)));
for (const t of Object.values(TOKENS)) {
  try {
    const { request } = await testnetClient.simulateContract({ account, address: t.address, abi: ERC20_ABI, functionName: "faucet" });
    const hash = await wc.writeContract(request);
    await testnetClient.waitForTransactionReceipt({ hash });
    console.log(`${t.symbol} faucet ok: https://testnet-explorer.hskchain.net/tx/${hash}`);
  } catch (e: any) { console.log(`${t.symbol} faucet failed: ${e.shortMessage ?? e.message}`); }
}
console.log("After:", await balances(account.address, Object.values(TOKENS)));
