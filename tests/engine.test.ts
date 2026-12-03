import { describe, expect, it } from "vitest";
import { parsePools, parseOhlcv, parseTrades, parseTokenInfo, type Pool } from "@/lib/cg/parse";
import { poolFeatures } from "@/lib/engine/features";
import { opportunityScore, riskScore, confidence, verdict, OPP_WEIGHTS, RISK_WEIGHTS } from "@/lib/engine/scoring";
import { validPool, crossCheckRatio, buildCard } from "@/lib/agent/pipeline";
import { exitRisk } from "@/lib/agent/wallet";
import { fx } from "./helpers";

const pool = (): Pool => parsePools(fx("pool"))[0];
const mk = (o: Partial<Pool> = {}): Pool => ({ ...pool(), ...o });

describe("features", () => {
  it("computes ratios from real pool data and keeps missing inputs null", () => {
    const f = poolFeatures(pool());
    expect(f.turnover24).toBeGreaterThan(0);
    expect(f.completeness).toBeGreaterThan(0.8);
    const g = poolFeatures(mk({ liquidityUsd: null, volume: { m5: null, h1: null, h6: null, h24: null } }));
    expect(g.turnover24).toBeNull();
    expect(g.volAccel1h).toBeNull();
  });
  it("volume acceleration = last hour vs 24h hourly average", () => {
    const f = poolFeatures(mk({ volume: { m5: 1, h1: 3000, h6: 6000, h24: 24000 } }));
    expect(f.volAccel1h).toBeCloseTo(3);
    expect(f.volAccel6h).toBeCloseTo(1);
  });
});

describe("scores", () => {
  it("weights sum to 100", () => {
    expect(Object.values(OPP_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
    expect(Object.values(RISK_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });
  it("is deterministic and bounded", () => {
    const p = pool(); const f = poolFeatures(p, Date.parse("2026-12-02T15:00:00Z"));
    const a = opportunityScore(p, f, { trendingOnCoinGecko: false }), b = opportunityScore(p, f, { trendingOnCoinGecko: false });
    expect(a).toEqual(b);
    expect(a.score).toBeGreaterThanOrEqual(0); expect(a.score).toBeLessThanOrEqual(100);
    expect(a.components.every((c) => c.evidence.length > 10)).toBe(true);
  });
  it("already-trending tokens get no attention-gap points", () => {
    const p = pool(); const f = poolFeatures(p);
    const gap = (t: boolean) => opportunityScore(p, f, { trendingOnCoinGecko: t }).components.find((c) => c.key === "attentionGap")!.points;
    expect(gap(true)).toBe(0); expect(gap(false)).toBeGreaterThan(0);
  });
  it("unknown risk inputs are scored 0.5, never as safe", () => {
    const p = mk({ createdAt: null }); const r = riskScore({ pool: p, features: poolFeatures(p) });
    const sec = r.components.find((c) => c.key === "security")!;
    expect(sec.missing).toBe(true);
    expect(sec.points).toBe(RISK_WEIGHTS.security * 0.5);
  });
  it("live mint/freeze authority and risky Token-2022 extensions are critical flags", () => {
    const p = pool(); const f = poolFeatures(p);
    const r = riskScore({ pool: p, features: f, mint: { mint: p.baseToken.address, program: "spl-token-2022", decimals: 6, supply: 1e9, mintAuthority: "Auth111", freezeAuthority: null, extensions: ["permanentDelegate"], riskyExtensions: ["permanentDelegate"], slot: 1 } });
    expect(r.critical).toEqual(expect.arrayContaining(["mint-authority", "risky-extension"]));
    expect(r.flags.join(" ")).toMatch(/Mint authority is still live/);
  });
  it("uses real token-info, candles and trades in the risk score", () => {
    const p = pool(); const f = poolFeatures(p);
    const r = riskScore({ pool: p, features: f, tokenInfo: parseTokenInfo(fx("token-info")), candles: parseOhlcv(fx("ohlcv-hour")), trades: parseTrades(fx("trades")) });
    expect(r.components.find((c) => c.key === "volatility")!.missing).toBe(false);
    expect(r.components.find((c) => c.key === "concentration")!.evidence).toMatch(/CoinGecko/);
  });
  it("thin liquidity is flagged and critical", () => {
    const p = mk({ liquidityUsd: 8000 }); const r = riskScore({ pool: p, features: poolFeatures(p) });
    expect(r.critical).toContain("thin-liquidity");
  });
  it("confidence rewards observed inputs and cross-source agreement", () => {
    const p = pool(); const r = riskScore({ pool: p, features: poolFeatures(p) });
    expect(confidence(r, 1).score).toBeGreaterThan(confidence(r, 0).score);
    expect(confidence(r, null).evidence).toMatch(/not checked/);
  });
});

describe("verdicts and cards", () => {
  it("RESEARCH needs high opportunity, low risk, a deep-dive and no critical flag", () => {
    expect(verdict(80, 30, { deepDived: true, critical: [] })).toBe("RESEARCH");
    expect(verdict(80, 30, { deepDived: false, critical: [] })).toBe("WATCH");
    expect(verdict(80, 30, { deepDived: true, critical: ["mint-authority"] })).toBe("HIGH-RISK MOMENTUM");
    expect(verdict(80, 60, { deepDived: true, critical: [] })).toBe("HIGH-RISK MOMENTUM");
    expect(verdict(50, 10, { deepDived: true, critical: [] })).toBe("WATCH");
    expect(verdict(20, 10, { deepDived: true, critical: [] })).toBe("NOISE");
  });
  it("validation rejects stables, SOL, thin and incomplete pools", () => {
    expect(validPool(mk({ liquidityUsd: 100 }))).toMatch(/liquidity/);
    expect(validPool(mk({ baseToken: { ...pool().baseToken, symbol: "USDC" } }))).toMatch(/stable/);
    expect(validPool(mk({ priceUsd: null }))).toMatch(/price/);
    expect(validPool(pool())).toBeNull();
  });
  it("cross-check ratio is 1 when CoinGecko and Solana agree", () => {
    const p = mk({ tx: { ...pool().tx, h1: { buys: 300, sells: 300, buyers: 1, sellers: 1 } } });
    expect(crossCheckRatio(p, { address: "x", sampled: 100, spanMinutes: 10, perMinute: 10, failedPct: 0, newestAt: null, oldestAt: null, signatures: [] })).toBeCloseTo(1);
    expect(crossCheckRatio(p, null)).toBeNull();
  });
  it("cards answer what / why / changed / evidence / risks / missing / monitor, with labelled claims", () => {
    const p = pool(); const f = poolFeatures(p);
    const o = opportunityScore(p, f, { trendingOnCoinGecko: false }); const r = riskScore({ pool: p, features: f });
    const card = buildCard({ pool: p, features: f, opportunity: o, risk: r, confidence: confidence(r, null), verdict: "WATCH", verdictText: "", origin: ["trending"], trendingOnCoinGecko: false }, { list: { endpoint: "trendingPools", via: "test", fetchedAt: "2026-12-02T00:00:00Z" } });
    expect(card.what).toContain(p.baseToken.symbol!);
    for (const k of ["why", "whatChanged", "evidence"] as const) expect(card[k].length).toBeGreaterThan(0);
    expect(card.whatChanged.every((c) => c.kind === "FACT" && c.source)).toBe(true);
    expect(card.missing.join(" ")).toMatch(/not assessed/);
    expect(card.monitorNext.length).toBeGreaterThan(1);
  });
  it("wallet exit risk compares position size with total liquidity", () => {
    expect(exitRisk(10_000, 100_000).label).toBe("HIGH");
    expect(exitRisk(2_000, 150_000).label).toBe("MEDIUM");
    expect(exitRisk(100, 5_000_000).label).toBe("LOW");
    expect(exitRisk(null, 1e6).label).toBe("UNPRICED");
  });
});

describe("top_holders (paid plan)", () => {
  it("CoinGecko top_holders concentration takes precedence and is attributed", async () => {
    const { riskScore } = await import("@/lib/engine/scoring");
    const { parsePools } = await import("@/lib/cg/parse");
    const { poolFeatures } = await import("@/lib/engine/features");
    const fx = (await import("./helpers")).fx;
    const pool = parsePools(fx("trending-pools"))[0];
    const r = riskScore({ pool, features: poolFeatures(pool), holdersTop10Pct: 72, rpcTop10Pct: 10 });
    const c = r.components.find((x: any) => x.key === "concentration" || x.id === "concentration" || /concentration/i.test(x.label));
    expect(JSON.stringify(c)).toContain("CoinGecko top_holders");
    expect(r.flags.join(" ")).toMatch(/top-10 holders own 72\.0%/);
  });
});

describe("rules v2: holder concentration is critical", () => {
  it("top-10 > 60% is a critical flag that blocks RESEARCH (capped at HIGH-RISK MOMENTUM)", () => {
    const p = pool();
    const r = riskScore({ pool: p, features: poolFeatures(p), holdersTop10Pct: 71.5 });
    expect(r.critical).toContain("concentrated-holders");
    expect(verdict(90, 20, { deepDived: true, critical: r.critical })).toBe("HIGH-RISK MOMENTUM");
    expect(verdict(55, 20, { deepDived: true, critical: r.critical })).toBe("WATCH");
  });
  it("exactly 60% or less is not critical (still scored and flagged above 40%)", () => {
    const p = pool();
    const r = riskScore({ pool: p, features: poolFeatures(p), holdersTop10Pct: 60 });
    expect(r.critical).not.toContain("concentrated-holders");
    expect(r.flags.join(" ")).toMatch(/top-10 holders own 60\.0%/);
  });
});
