import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { PAIRS } from "../../../lib/config";
import { recordWalletTrade } from "../../../lib/store";
import type { Trade } from "../../../lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HASH = /^0x[0-9a-fA-F]{64}$/;
const pairIds = new Set(PAIRS.map((p) => p.id));

export async function POST(req: Request) {
  const body = await req.json().catch(() => null) as Partial<Trade> | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid body" }, { status: 400 });

  const pair = String(body.pair ?? "");
  const side = body.side;
  const qty = Number(body.qty);
  const price = Number(body.price);
  const usd = Number(body.usd);
  const txHash = typeof body.txHash === "string" ? body.txHash : "";
  const wallet = typeof body.wallet === "string" ? body.wallet : "";
  const reason = typeof body.reason === "string" ? body.reason.slice(0, 300) : "manual swap (wallet)";

  if (!pairIds.has(pair)) return NextResponse.json({ error: "Unknown pair" }, { status: 400 });
  if (side !== "BUY" && side !== "SELL") return NextResponse.json({ error: "Side must be BUY or SELL" }, { status: 400 });
  if (![qty, price, usd].every((n) => Number.isFinite(n) && n >= 0) || qty <= 0) {
    return NextResponse.json({ error: "qty, price and usd must be finite non-negative numbers (qty > 0)" }, { status: 400 });
  }
  if (!HASH.test(txHash)) return NextResponse.json({ error: "txHash must be a 0x-prefixed 32-byte hash" }, { status: 400 });
  if (wallet && !isAddress(wallet)) return NextResponse.json({ error: "Invalid wallet address" }, { status: 400 });

  const trade: Trade = {
    id: txHash.slice(2, 10),
    time: new Date().toISOString(),
    pair, side, qty, price, usd,
    reason, mode: "WALLET", txHash, wallet: wallet || undefined,
  };
  recordWalletTrade(trade);
  return NextResponse.json({ ok: true, trade });
}
