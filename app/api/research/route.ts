import { cg, sol } from "@/lib/service";
import { researchPool } from "@/lib/agent/research";
import { json, fail, limited, clientKey } from "@/lib/http";
import { isSolanaAddress } from "@/lib/solana/rpc";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const memo = new Map<string, { at: number; r: unknown }>();
export async function GET(req: Request) {
  const pool = new URL(req.url).searchParams.get("pool") || "";
  if (!isSolanaAddress(pool)) return json({ error: "pass ?pool=<Solana pool address>" }, { status: 400 });
  const hit = memo.get(pool);
  if (hit && Date.now() - hit.at < 3 * 60_000) return json({ report: hit.r, cached: true, attribution: "Data by CoinGecko API" });
  if (limited(`research:${clientKey(req)}`, 6, 60_000)) return json({ error: "Too many research requests: wait a minute (protects the shared CoinGecko rate limit)" }, { status: 429 });
  try { const r = await researchPool(cg(), sol(), pool); memo.set(pool, { at: Date.now(), r }); return json({ report: r, cached: false, attribution: "Data by CoinGecko API" }); } catch (e) { return fail(e); }
}
