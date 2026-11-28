// Creates a burner wallet for HSK testnet and writes it to .env.local. Prints ONLY the address.
import fs from "node:fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const file = ".env.local";
const existing = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
if (/^PRIVATE_KEY=0x[0-9a-fA-F]{64}/m.test(existing) && !process.argv.includes("--force")) {
  const pk = existing.match(/^PRIVATE_KEY=(0x[0-9a-fA-F]{64})/m)![1];
  console.log(`Burner already exists: ${privateKeyToAccount(pk as `0x${string}`).address} (use --force to replace)`);
  process.exit(0);
}
const pk = generatePrivateKey();
const address = privateKeyToAccount(pk).address;
let body = existing.replace(/^PRIVATE_KEY=.*\n?/m, "");
if (!/^DRY_RUN=/m.test(body)) body += "DRY_RUN=true\n";
body = `# Burner wallet for HSK Chain TESTNET only. Never fund with real assets.\nPRIVATE_KEY=${pk}\n` + body.replace(/^# Burner wallet.*\n/m, "");
fs.writeFileSync(file, body, { mode: 0o600 });
console.log(`New burner wallet: ${address}`);
console.log(`Saved to ${file} (gitignored). Fund it with test HSK at https://faucet.hskchain.net/faucet`);
