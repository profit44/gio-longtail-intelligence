import { loadPublicLedger, verifyChain, getStore } from "@/lib/store/ledger";
import { json, fail } from "@/lib/http";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const pub = await loadPublicLedger();
    const store = await getStore();
    const session = await store.list();
    return json({ public: { source: pub.source, chain: verifyChain(pub.records), latest: pub.records.slice(-5).reverse().map((r) => ({ seq: r.seq, at: r.at, scanId: r.scanId, agent: r.agent, mode: r.mode, candidates: r.candidates.length, hash: r.hash, prevHash: r.prevHash })) }, session: { store: store.kind, chain: verifyChain(session), count: session.length } });
  } catch (e) { return fail(e); }
}
