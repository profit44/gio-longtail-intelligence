import { readDevnetMemo, rpcConfigFromEnv } from "@/lib/solana/rpc";
import { json, fail } from "@/lib/http";
export const dynamic = "force-dynamic";
/** Verify that a devnet transaction carries the memo "GIO-LONGTAIL v1 report <hash>". Read-only. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const sig = u.searchParams.get("sig") || ""; const hash = (u.searchParams.get("hash") || "").toLowerCase();
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig)) return json({ error: "invalid signature" }, { status: 400 });
  if (!/^[0-9a-f]{64}$/.test(hash)) return json({ error: "invalid hash" }, { status: 400 });
  try {
    const r = await readDevnetMemo(rpcConfigFromEnv(), sig);
    const expected = `GIO-LONGTAIL v1 report ${hash}`;
    return json({ ...r, expected, verified: Boolean(r.memo && r.memo.includes(expected)), explorer: `https://explorer.solana.com/tx/${sig}?cluster=devnet` });
  } catch (e) { return fail(e); }
}
