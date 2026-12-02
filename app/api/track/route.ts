import { cg } from "@/lib/service";
import { trackRecord } from "@/lib/agent/track";
import { json, fail } from "@/lib/http";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
let memo: { at: number; v: unknown } | null = null;
export async function GET(req: Request) {
  const h = Number(new URL(req.url).searchParams.get("horizon") || 6);
  const horizon = [1, 6, 24, 72].includes(h) ? h : 6;
  if (memo && Date.now() - memo.at < 5 * 60_000 && (memo.v as any).summary.horizonHours === horizon) return json({ ...(memo.v as object), cached: true });
  try { const v = await trackRecord(cg(), process.env, { horizonHours: horizon }); memo = { at: Date.now(), v }; return json({ ...v, attribution: "Data by CoinGecko API" }); } catch (e) { return fail(e); }
}
