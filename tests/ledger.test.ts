import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { JsonlStore, SqliteStore, verifyChain, recordHash, GENESIS, type LedgerRecord } from "@/lib/store/ledger";
import { grade, tokensToPrice } from "@/lib/engine/tracker";
import type { RadarScan } from "@/lib/agent/pipeline";
import { parsePools } from "@/lib/cg/parse";
import { fx } from "./helpers";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "gio-"));
function fakeScan(id: string, at: string, verdicts: string[]): RadarScan {
  const pools = parsePools(fx("trending-pools")).slice(0, verdicts.length);
  return { scanId: id, generatedAt: at, mode: "keyless", durationMs: 1, steps: [], listedMovers: [], regime: null, sources: [], warnings: [],
    candidates: pools.map((p, i) => ({ pool: p, features: {} as any, opportunity: { score: 70, components: [], method: "" }, risk: { score: 30, components: [], method: "", flags: [], critical: [] }, confidence: { score: 60, evidence: "" }, verdict: verdicts[i] as any, verdictText: "", origin: ["trending"], trendingOnCoinGecko: false, card: {} as any, sources: [] })) };
}

describe("append-only hash-chained ledger", () => {
  it("JSONL: appends, chains and verifies; any edit breaks the chain", async () => {
    const f = path.join(tmp(), "l.jsonl"); const s = new JsonlStore(f);
    await s.append(fakeScan("a", "2026-12-01T00:00:00Z", ["RESEARCH", "WATCH"]), "test");
    await s.append(fakeScan("b", "2026-12-01T06:00:00Z", ["NOISE"]), "test");
    const recs = await s.list();
    expect(recs[0].prevHash).toBe(GENESIS); expect(recs[1].prevHash).toBe(recs[0].hash);
    expect(verifyChain(recs).ok).toBe(true);
    const tampered: LedgerRecord[] = JSON.parse(JSON.stringify(recs)); tampered[0].candidates[0].priceUsd = 999;
    expect(verifyChain(tampered)).toMatchObject({ ok: false, brokenAt: 0 });
    const reordered = [recs[1], recs[0]];
    expect(verifyChain(reordered).ok).toBe(false);
    const { hash, ...rest } = recs[1]; expect(recordHash(rest)).toBe(hash);
  });
  it("SQLite: triggers block UPDATE and DELETE", async () => {
    const { DatabaseSync } = await import("node:sqlite");
    const s = new SqliteStore(path.join(tmp(), "g.db"), DatabaseSync);
    await s.append(fakeScan("a", "2026-12-01T00:00:00Z", ["RESEARCH"]), "test");
    expect(() => s.raw().exec("UPDATE scans SET body = '{}'")).toThrow(/append-only/);
    expect(() => s.raw().exec("DELETE FROM scans")).toThrow(/append-only/);
    expect(verifyChain(await s.list()).ok).toBe(true);
  });
});

describe("track-record grading", () => {
  const recs = async () => { const s = new JsonlStore(path.join(tmp(), "l.jsonl")); await s.append(fakeScan("a", "2026-12-01T00:00:00Z", ["RESEARCH", "HIGH-RISK MOMENTUM", "WATCH", "NOISE", "RESEARCH"]), "t"); await s.append(fakeScan("b", new Date().toISOString(), ["RESEARCH"]), "t"); return s.list(); };
  it("grades useful, false positive, missed, unresolved and pending honestly", async () => {
    const r = await recs(); const c = r[0].candidates;
    const prices: Record<string, number> = { [c[0].token]: c[0].priceUsd! * 1.5, [c[1].token]: c[1].priceUsd! * 0.5, [c[2].token]: c[2].priceUsd! * 2, [c[3].token]: c[3].priceUsd! };
    const g = grade(r, prices, Date.now(), 6);
    const by = (i: number) => g.items.find((x) => x.scanId === "a" && x.pool === c[i].pool)!.outcome;
    expect(by(0)).toBe("USEFUL"); expect(by(1)).toBe("FALSE POSITIVE"); expect(by(2)).toBe("MISSED"); expect(by(3)).toBe("IGNORED"); expect(by(4)).toBe("UNRESOLVED");
    expect(g.items.find((x) => x.scanId === "b")!.outcome).toBe("PENDING");
    expect(g.summary.flagged).toMatchObject({ n: 3, useful: 1, falsePositive: 1, unresolved: 1 });
    expect(g.summary.hitRatePct).toBe(50);
    expect(g.summary.worstCaseFalsePositiveRatePct).toBeCloseTo(66.7, 1);
    expect(g.summary.unflagged.missed).toBe(1);
  });
  it("tokens outside the price budget are NOT CHECKED, not counted as failures", async () => {
    const r = await recs();
    const g = grade(r, {}, Date.now(), 6, new Set());
    expect(g.summary.graded).toBe(0); expect(g.summary.notChecked).toBe(5);
  });
  it("price budget prioritises flagged tokens", async () => {
    const r = await recs();
    const want = tokensToPrice(r, 2);
    expect(want.length).toBe(2);
    expect(want).toContain(r[1].candidates[0].token);
  });
});

describe("illiquid exits", () => {
  it("a flagged token whose liquidity was pulled is a FALSE POSITIVE even if its quoted price soared", async () => {
    const { grade } = await import("@/lib/engine/tracker");
    const at = new Date(Date.now() - 10 * 3600_000).toISOString();
    const rec: any = { v: 1, seq: 0, scanId: "x", at, mode: "keyless", agent: "t", prevHash: "0", hash: "h", candidates: [
      { token: "A", pool: "p", symbol: "A", verdict: "HIGH-RISK MOMENTUM", priceUsd: 0.0001, opportunity: 80, risk: 60, confidence: 50 },
      { token: "B", pool: "q", symbol: "B", verdict: "WATCH", priceUsd: 1, opportunity: 50, risk: 40, confidence: 50 } ] };
    const g = grade([rec], { A: 0.27, B: 5 }, Date.now(), 6, undefined, { A: 0.015, B: 50000 });
    expect(g.items[0].outcome).toBe("FALSE POSITIVE"); expect(g.items[0].illiquid).toBe(true);
    expect(g.items[1].outcome).toBe("MISSED");
    expect(g.summary.flagged.avgReturnPct).toBeNull(); // illiquid returns excluded from averages
    expect(g.summary.illiquid).toBe(1);
  });
});

describe("rules version stamping", () => {
  it("new records carry the rules version; v1 records without it still verify", async () => {
    const { recordHash, verifyChain, GENESIS } = await import("@/lib/store/ledger");
    const { RULES_VERSION } = await import("@/lib/engine/scoring");
    const old: any = { v: 1, seq: 0, scanId: "a", at: "2026-12-02T00:00:00Z", mode: "keyless", agent: "t", candidates: [], prevHash: GENESIS };
    old.hash = recordHash(old);
    const nu: any = { v: 1, seq: 1, scanId: "b", at: "2026-12-03T00:00:00Z", mode: "pro", agent: "t", rules: RULES_VERSION, candidates: [], prevHash: old.hash };
    nu.hash = recordHash(nu);
    expect(verifyChain([old, nu]).ok).toBe(true);
    expect(recordHash({ ...nu, rules: "v1" })).not.toBe(nu.hash); // the version is covered by the hash
    expect(RULES_VERSION).toMatch(/^v2-/);
  });
  it("the committed public ledger (v1 records) still verifies unchanged", async () => {
    const fs = await import("node:fs");
    const { verifyChain } = await import("@/lib/store/ledger");
    const recs = fs.readFileSync("data/ledger.jsonl", "utf8").split("\n").filter(Boolean).map((l: string) => JSON.parse(l));
    expect(verifyChain(recs).ok).toBe(true);
  });
});
