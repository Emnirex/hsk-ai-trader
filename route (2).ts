import { NextResponse } from "next/server";
import { chat } from "../../../lib/commands";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const { message } = (await req.json().catch(() => ({}))) as { message?: string };
  if (!message || typeof message !== "string" || message.length > 500) return NextResponse.json({ reply: "Send a short command, e.g. 'status'." }, { status: 400 });
  const out = await chat(message);
  return NextResponse.json(out);
}
