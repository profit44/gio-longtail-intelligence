import { cg, sol } from "@/lib/service";
import { analyzeWallet } from "@/lib/agent/wallet";
import { json, fail, limited, clientKey } from "@/lib/http";
import { isSolanaAddress } from "@/lib/solana/rpc";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address") || "";
  if (!isSolanaAddress(address)) return json({ error: "pass ?address=<Solana wallet address>" }, { status: 400 });
  if (limited(`wallet:${clientKey(req)}`, 6, 60_000)) return json({ error: "Too many wallet checks: wait a minute" }, { status: 429 });
  try { return json({ report: await analyzeWallet(cg(), sol(), address), attribution: "Data by CoinGecko API" }); } catch (e) { return fail(e); }
}
