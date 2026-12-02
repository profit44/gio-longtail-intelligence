import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockUpstream, FAST_ENV } from "./helpers";

const SECRET = "CG-THIS-IS-A-TEST-SECRET-KEY";
async function load() {
  vi.resetModules();
  const c = await import("@/lib/cg/client"); c.__resetClientState();
  (await import("@/lib/store/ledger")).__resetStore();
  return {
    radar: await import("@/app/api/radar/route"), research: await import("@/app/api/research/route"), wallet: await import("@/app/api/wallet/route"),
    track: await import("@/app/api/track/route"), health: await import("@/app/api/health/route"), anchor: await import("@/app/api/anchor/route"), ledger: await import("@/app/api/ledger/route"),
  };
}
const req = (p: string) => new Request(`http://localhost${p}`);
beforeEach(() => { Object.assign(process.env, FAST_ENV, { STORE: "jsonl", LEDGER_FILE: `/tmp/gio-test-${process.pid}-${Math.random()}.jsonl` }); delete process.env.COINGECKO_API_KEY; delete process.env.LEDGER_URL; delete process.env.SNAPSHOT_URL; });
afterEach(() => vi.unstubAllGlobals());

describe("API routes (mocked upstream, real recorded payloads)", () => {
  it("GET /api/radar?wait=1 runs the 10-step agent and returns labelled cards", async () => {
    vi.stubGlobal("fetch", mockUpstream());
    const { radar } = await load();
    const res = await radar.GET(req("/api/radar?wait=1"));
    const j = await res.json();
    expect(res.status).toBe(200);
    expect(j.source).toBe("live");
    expect(j.attribution).toBe("Data by CoinGecko API");
    expect(j.scan.steps.map((s: any) => s.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(j.scan.candidates.length).toBeGreaterThan(3);
    const c = j.scan.candidates[0];
    expect(c.card.why.some((x: any) => ["FACT", "ESTIMATE", "OPINION"].includes(x.kind))).toBe(true);
    expect(c.card.missing.length).toBeGreaterThan(0);
  }, 30000);
  it("radar falls back to the labelled agent snapshot when CoinGecko is down", async () => {
    vi.stubGlobal("fetch", mockUpstream({ cg: "down" }));
    const { radar } = await load();
    const j = await (await radar.GET(req("/api/radar?wait=1"))).json();
    expect(j.source).toBe("agent-snapshot");
    expect(j.note).toMatch(/live scan failed/);
  }, 30000);
  it("radar degrades to the snapshot on persistent 429", async () => {
    vi.stubGlobal("fetch", mockUpstream({ cg: "429" }));
    const { radar } = await load();
    const j = await (await radar.GET(req("/api/radar?wait=1"))).json();
    expect(j.source).toBe("agent-snapshot");
  }, 30000);
  it("GET /api/research returns a full evidence report with a SHA-256 hash", async () => {
    vi.stubGlobal("fetch", mockUpstream());
    const { research } = await load();
    const res = await research.GET(req("/api/research?pool=Fe7bpDYCs74GqiCUF14HwgUMToPKV1d9mDYVX5BTohFr"));
    const j = await res.json();
    expect(res.status).toBe(200);
    expect(j.report.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(j.report.steps.length).toBe(10);
    expect(j.report.onchain.mint).not.toBeNull();
    expect(j.report.onchain.largest.error).toMatch(/429/);
    expect(j.report.claims.every((c: any) => ["FACT", "ESTIMATE", "OPINION"].includes(c.kind))).toBe(true);
  }, 30000);
  it("research validates input and returns 404 for unknown pools", async () => {
    vi.stubGlobal("fetch", vi.fn(async (u: string) => (String(u).includes("solana.com") ? new Response("{}") : new Response(JSON.stringify({ errors: [{ status: "404" }] }), { status: 404 }))));
    const { research } = await load();
    expect((await research.GET(req("/api/research?pool=<script>"))).status).toBe(400);
    expect((await research.GET(req("/api/research?pool=Fe7bpDYCs74GqiCUF14HwgUMToPKV1d9mDYVX5BTohFr"))).status).toBe(404);
  });
  it("GET /api/wallet prices SPL holdings and labels exit risk", async () => {
    vi.stubGlobal("fetch", mockUpstream());
    const { wallet } = await load();
    const res = await wallet.GET(req("/api/wallet?address=vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg"));
    const j = await res.json();
    expect(res.status).toBe(200);
    expect(j.report.sol).toBe(2.5);
    expect(j.report.holdings.every((h: any) => ["LOW", "MEDIUM", "HIGH", "UNPRICED"].includes(h.exitRisk))).toBe(true);
    expect((await wallet.GET(req("/api/wallet?address=nope"))).status).toBe(400);
  }, 30000);
  it("GET /api/track grades the bundled ledger and verifies its hash chain", async () => {
    vi.stubGlobal("fetch", mockUpstream());
    const { track } = await load();
    const j = await (await track.GET(req("/api/track?horizon=1"))).json();
    expect(j.chain.ok).toBe(true);
    expect(j.summary.rules.usefulPct).toBe(10);
  }, 30000);
  it("GET /api/anchor validates signature/hash and verifies devnet memos", async () => {
    vi.stubGlobal("fetch", mockUpstream());
    const { anchor } = await load();
    expect((await anchor.GET(req("/api/anchor?sig=x&hash=y"))).status).toBe(400);
    const j = await (await anchor.GET(req(`/api/anchor?sig=${"5".repeat(88)}&hash=${"a".repeat(64)}`))).json();
    expect(j.found).toBe(true);
    expect(j.verified).toBe(false); // the recorded devnet memo is someone else's, so it must NOT verify
    expect(j.explorer).toContain("cluster=devnet");
  });
  it("invalid API key: health reports rejection and nothing leaks the key", async () => {
    process.env.COINGECKO_API_KEY = SECRET;
    vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => (String(u).includes("pro-api") ? new Response(JSON.stringify({ status: { error_message: "Invalid API Key" } }), { status: 401 }) : mockUpstream()(u, init))));
    const { health, radar } = await load();
    const h = await (await health.GET()).text();
    const r = await (await radar.GET(req("/api/radar?wait=1"))).text();
    expect(JSON.parse(h).coingecko.keyRejected).toBe(true);
    expect(JSON.parse(h).coingecko.mode).toBe("keyless");
    for (const body of [h, r]) expect(body).not.toContain(SECRET);
  }, 30000);
  it("GET /api/ledger reports public + session chains", async () => {
    vi.stubGlobal("fetch", mockUpstream());
    const { ledger } = await load();
    const j = await (await ledger.GET()).json();
    expect(j.public.chain.ok).toBe(true);
    expect(j.session.store).toBe("jsonl");
  });
});
