import { after } from "next/server";
import { radar } from "@/lib/service";
import { json, fail, limited, clientKey } from "@/lib/http";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const force = q.get("fresh") === "1" && !limited(`fresh:${clientKey(req)}`, 2, 5 * 60_000);
  try {
    const r = await radar({ force, wait: q.get("wait") === "1", background: (p) => { try { after(() => p); } catch { /* outside a request scope (tests): the promise still runs */ } } });
    return json({ ...r, attribution: "Data by CoinGecko API" });
  } catch (e) { return fail(e); }
}
