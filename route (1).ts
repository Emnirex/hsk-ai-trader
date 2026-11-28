import { NextResponse } from "next/server";
import { APP, MAINNET, PAIRS, TESTNET, TOKENS } from "../../../lib/config";
import { riskParams } from "../../../lib/risk";
import { loadSettings, loadState } from "../../../lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const state = loadState();
  const settings = loadSettings();
  const age = state.heartbeat ? (Date.now() - Date.parse(state.heartbeat)) / 1000 : null;
  return NextResponse.json({
    state, settings, risk: riskParams(settings),
    agentAlive: age !== null && age < Math.max(settings.intervalSec * 3, 90), heartbeatAgeSec: age,
    config: {
      envDryRun: APP.envDryRun, llm: !!APP.openaiKey,
      testnet: {
        chainId: TESTNET.chainId, name: TESTNET.name, rpc: TESTNET.rpc, explorer: TESTNET.explorer,
        faucet: TESTNET.faucet, router: TESTNET.router, quoter: TESTNET.quoter, factory: TESTNET.factory,
      },
      mainnet: { explorer: MAINNET.explorer, router: MAINNET.router, quoter: MAINNET.quoter, factory: MAINNET.factory },
      tokens: Object.values(TOKENS),
      pairs: PAIRS.map((p) => ({
        id: p.id, fee: p.fee, ref: p.refSymbol,
        testnetPool: p.testnetPool, mainnetPool: p.mainnetPool,
        base: p.base, quote: p.quote,
      })),
    },
  });
}
