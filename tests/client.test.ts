import { beforeEach, describe, expect, it, vi } from "vitest";
import { cgGet, route, configFromEnv, __resetClientState, keyWasRejected, CgError, effectiveMode, endpointStats } from "@/lib/cg/client";

const ok = (b: unknown = { ok: 1 }) => new Response(JSON.stringify(b), { status: 200 });
const st = (s: number, h: Record<string, string> = {}) => new Response(JSON.stringify({ status: { error_message: `err ${s}` } }), { status: s, headers: h });
const base = (over: Partial<ReturnType<typeof configFromEnv>> = {}) => ({ ...configFromEnv({}), spacingMs: { "coingecko-pro": 0, "coingecko-demo": 0, "coingecko-keyless": 0, "geckoterminal-public": 0 }, sleep: async () => {}, ...over });
beforeEach(() => __resetClientState());

describe("routing by plan", () => {
  it("pro key → pro-api host + x-cg-pro-api-key header, key never in URL", () => {
    const r = route(base({ apiKey: "CG-secret123", plan: "pro" }), "pool", { address: "Fe7bpDYCs74GqiCUF14HwgUMToPKV1d9mDYVX5BTohFr" });
    expect(r.url.startsWith("https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools/")).toBe(true);
    expect(r.headers).toEqual({ "x-cg-pro-api-key": "CG-secret123" });
    expect(r.url).not.toContain("secret");
  });
  it("demo key → api.coingecko.com + x-cg-demo-api-key; analyst-only endpoints refused", () => {
    const c = base({ apiKey: "CG-demo", plan: "demo" });
    expect(route(c, "ping").headers).toEqual({ "x-cg-demo-api-key": "CG-demo" });
    expect(() => route(c, "topHolders", { address: "Fe7bpDYCs74GqiCUF14HwgUMToPKV1d9mDYVX5BTohFr" })).toThrow(/paid/);
  });
  it("keyless → CoinGecko public for keyless endpoints, GeckoTerminal public for on-chain ones, refuses paid-only", () => {
    const c = base();
    expect(effectiveMode(c)).toBe("keyless");
    expect(route(c, "coinsMarkets").url).toContain("https://api.coingecko.com/api/v3/coins/markets");
    expect(route(c, "tokenInfo", { address: "2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM" }).url).toContain("https://api.geckoterminal.com/api/v2/networks/solana/tokens/");
    expect(() => route(c, "topHolders", { address: "2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM" })).toThrow(CgError);
  });
  it("rejects path-param injection", () => {
    expect(() => route(base(), "pool", { address: "../../etc/passwd" })).toThrow(/invalid path param/);
    expect(() => route(base(), "pool", { address: "abc?x=1" })).toThrow(/invalid path param/);
  });
  it("env config: plan defaults to pro, demo selectable, blank key = keyless", () => {
    expect(configFromEnv({ COINGECKO_API_KEY: " CG-x " }).apiKey).toBe("CG-x");
    expect(configFromEnv({ COINGECKO_API_KEY: "CG-x", COINGECKO_API_PLAN: "DEMO" }).plan).toBe("demo");
    expect(configFromEnv({ COINGECKO_API_KEY: "" }).apiKey).toBeUndefined();
  });
  it("key lookup order: COINGECKO_API_KEY, then CG_API_KEY, then the tolerated alias COINGECKO_APY_KEY", () => {
    expect(configFromEnv({ COINGECKO_APY_KEY: "CG-alias" }).apiKey).toBe("CG-alias");
    expect(configFromEnv({ CG_API_KEY: "CG-b", COINGECKO_APY_KEY: "CG-alias" }).apiKey).toBe("CG-b");
    expect(configFromEnv({ COINGECKO_API_KEY: "CG-a", CG_API_KEY: "CG-b", COINGECKO_APY_KEY: "CG-alias" }).apiKey).toBe("CG-a");
  });
});

describe("reliability", () => {
  it("retries 429 honouring Retry-After, then succeeds", async () => {
    const sleeps: number[] = [];
    const f = vi.fn().mockResolvedValueOnce(st(429, { "retry-after": "3" })).mockResolvedValueOnce(ok());
    const r = await cgGet(base({ fetchImpl: f as any, sleep: async (ms) => { sleeps.push(ms); } }), "ping");
    expect(r.data).toEqual({ ok: 1 });
    expect(f).toHaveBeenCalledTimes(2);
    expect(sleeps).toContain(3000);
    expect(endpointStats().ping.retries).toBe(1);
  });
  it("429 without Retry-After uses a 5s+ backoff; gives up after maxRetries with a rate-limit error", async () => {
    const sleeps: number[] = [];
    const f = vi.fn().mockResolvedValue(st(429));
    await expect(cgGet(base({ fetchImpl: f as any, maxRetries: 2, sleep: async (ms) => { sleeps.push(ms); } }), "ping")).rejects.toMatchObject({ kind: "rate-limit" });
    expect(f).toHaveBeenCalledTimes(3);
    expect(Math.min(...sleeps)).toBeGreaterThanOrEqual(5000);
  });
  it("retries 5xx and network errors", async () => {
    const f = vi.fn().mockResolvedValueOnce(st(503)).mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(ok());
    expect((await cgGet(base({ fetchImpl: f as any }), "ping")).data).toEqual({ ok: 1 });
  });
  it("does not retry 404/400", async () => {
    const f = vi.fn().mockResolvedValue(st(404));
    await expect(cgGet(base({ fetchImpl: f as any }), "pool", { address: "Fe7bpDYCs74GqiCUF14HwgUMToPKV1d9mDYVX5BTohFr" })).rejects.toMatchObject({ kind: "not-found" });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("invalid API key (401) → marks key rejected and transparently degrades to keyless", async () => {
    const urls: string[] = [];
    const f = vi.fn(async (u: string) => { urls.push(u); return u.includes("pro-api") ? st(401) : ok({ gecko_says: "ok" }); });
    const r = await cgGet(base({ apiKey: "CG-bad", plan: "pro", fetchImpl: f as any }), "ping");
    expect(r.source).toBe("coingecko-keyless");
    expect(keyWasRejected()).toBe(true);
    expect(urls[0]).toContain("pro-api.coingecko.com");
    expect(urls[1]).toContain("api.coingecko.com");
  });
  it("keyless CoinGecko on-chain 401 → falls back to GeckoTerminal public", async () => {
    const f = vi.fn(async (u: string) => (u.includes("api.coingecko.com") ? st(401) : ok({ data: [] })));
    const r = await cgGet(base({ fetchImpl: f as any }), "trendingPools");
    expect(r.source).toBe("geckoterminal-public");
  });
  it("caches within TTL and dedupes concurrent calls", async () => {
    const f = vi.fn(async () => ok());
    const c = base({ fetchImpl: f as any });
    await Promise.all([cgGet(c, "global"), cgGet(c, "global")]);
    const third = await cgGet(c, "global");
    expect(f).toHaveBeenCalledTimes(1);
    expect(third.cached).toBe(true);
  });
  it("serves stale cache (flagged stale) when a refresh fails", async () => {
    let fail = false;
    const f = vi.fn(async () => (fail ? st(503) : ok({ v: 1 })));
    const c = base({ fetchImpl: f as any, maxRetries: 0 });
    await cgGet(c, "global");
    fail = true;
    const r = await cgGet(c, "global", {}, {}, { noCache: true });
    expect(r.stale).toBe(true);
    expect(r.data).toEqual({ v: 1 });
  });
  it("times out slow responses", async () => {
    const f = vi.fn((_u: string, init: RequestInit) => new Promise((_, rej) => init.signal!.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" })))));
    await expect(cgGet(base({ fetchImpl: f as any, timeoutMs: 20, maxRetries: 0 }), "ping")).rejects.toMatchObject({ kind: "timeout" });
  });
  it("paces calls per host (rate-limit respect)", async () => {
    const times: number[] = [];
    const f = vi.fn(async () => { times.push(Date.now()); return ok(); });
    const c = { ...base({ fetchImpl: f as any }), spacingMs: { "coingecko-keyless": 60 }, sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)) };
    await Promise.all([cgGet(c, "ping"), cgGet(c, "global"), cgGet(c, "searchTrending")]);
    expect(times[2] - times[0]).toBeGreaterThanOrEqual(110);
  });
});
