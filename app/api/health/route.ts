import { cg, sol, snapshot } from "@/lib/service";
import { cgGet, callLog, endpointStats, effectiveMode, keyWasRejected } from "@/lib/cg/client";
import { ENDPOINTS } from "@/lib/cg/endpoints";
import { rpc, rpcLog, redactRpcUrl } from "@/lib/solana/rpc";
import { json } from "@/lib/http";
export const dynamic = "force-dynamic";
export async function GET() {
  const c = cg(); const s = sol();
  const t0 = Date.now();
  const ping = await cgGet(c, "ping").then((r) => ({ ok: true, ms: Date.now() - t0, via: r.source, cached: r.cached })).catch((e) => ({ ok: false, ms: Date.now() - t0, error: (e as Error).message }));
  const t1 = Date.now();
  const slot = await rpc<number>(s, "getSlot", [{ commitment: "confirmed" }], 10_000).then((v) => ({ ok: true, ms: Date.now() - t1, slot: v })).catch((e) => ({ ok: false, ms: Date.now() - t1, error: (e as Error).message }));
  const snap = await snapshot();
  return json({
    at: new Date().toISOString(),
    coingecko: { mode: effectiveMode(c), keyConfigured: Boolean(c.apiKey), plan: c.apiKey ? c.plan : null, keyRejected: keyWasRejected(), ping },
    solana: { rpc: redactRpcUrl(s.url), customRpc: Boolean(process.env.SOLANA_RPC_URL), slot },
    endpoints: Object.values(ENDPOINTS).map((e) => ({ id: e.id, path: e.path, minPlan: e.minPlan, keylessCg: e.keylessCg, gtFallback: Boolean((e as any).gtPath), purpose: e.purpose, ttlSec: e.ttlSec, stats: endpointStats()[e.id] || null })),
    calls: callLog().slice(0, 40), rpcCalls: rpcLog().slice(0, 30),
    snapshot: snap ? { generatedAt: snap.generatedAt, candidates: snap.candidates.length } : null,
    llm: Boolean(process.env.LLM_API_KEY),
  });
}
