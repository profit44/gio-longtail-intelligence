// Live smoke test against a running deployment (default: production). Real network, no mocks.
const B = process.argv[2] || process.env.E2E_BASE_URL || "https://gio-longtail-intelligence.vercel.app";
type R = { name: string; ok: boolean; detail: string };
const out: R[] = [];
async function check(name: string, fn: () => Promise<string>) {
  try { out.push({ name, ok: true, detail: await fn() }); } catch (e: any) { out.push({ name, ok: false, detail: String(e?.message || e) }); }
}
const get = async (p: string) => { const r = await fetch(B + p); if (!r.ok) throw new Error(`${p} → HTTP ${r.status}`); return r; };
let pool = "";
await check("GET /api/health", async () => { const d = await (await get("/api/health")).json(); if (!d.coingecko.ping.ok) throw new Error("CoinGecko ping failed"); return `mode=${d.coingecko.mode} ping=${d.coingecko.ping.ms}ms via ${d.coingecko.ping.via}; solana slot=${d.solana.slot.slot}`; });
await check("GET /api/radar", async () => { const d = await (await get("/api/radar")).json(); const c = d.scan.candidates; if (!c.length) throw new Error("no candidates"); pool = (c.find((x: any) => x.deep) || c[0]).pool.address; return `source=${d.source} scan=${d.scan.scanId} at=${d.scan.generatedAt} candidates=${c.length} attribution="${d.attribution}"`; });
await check("GET /api/research", async () => { const d = await (await get(`/api/research?pool=${pool}`)).json(); const r = d.report ?? d; return `pool=${pool} verdict=${r.card?.verdict ?? r.verdict} hash=${String(r.hash).slice(0, 16)}…`; });
await check("GET /api/wallet", async () => { const d = await (await get("/api/wallet?address=vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg")).json(); return `holdings=${d.holdings?.length ?? d.report?.holdings?.length}`; });
await check("GET /api/track?horizon=6", async () => { const d = await (await get("/api/track?horizon=6")).json(); if (!d.chain?.ok) throw new Error("ledger hash chain broken"); return `ledger=${d.ledgerSource} chainOk=${d.chain.ok} scans=${d.summary.scans} graded=${d.summary.graded} pending=${d.summary.pending}`; });
await check("GET /api/ledger", async () => { const d = await (await get("/api/ledger")).json(); if (!d.public.chain.ok) throw new Error("broken chain"); return `public ledger ${d.public.chain.count} records (${d.public.source}), chain ok`; });
await check("GET /GIO_LONGTAIL_DEMO.mp4", async () => { const r = await fetch(B + "/GIO_LONGTAIL_DEMO.mp4", { method: "HEAD" }); if (r.status !== 200) throw new Error(`HTTP ${r.status}`); return `HTTP ${r.status} ${r.headers.get("content-type")} ${r.headers.get("content-length")} bytes`; });
for (const r of out) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}  ${r.detail}`);
process.exit(out.every((r) => r.ok) ? 0 : 1);
