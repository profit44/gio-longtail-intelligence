import { describe, expect, it } from "vitest";
import * as P from "@/lib/cg/parse";
import { fx } from "./helpers";

describe("CoinGecko parsers on real recorded responses", () => {
  it("parses trending pools with included tokens and DEX", () => {
    const pools = P.parsePools(fx("trending-pools"));
    expect(pools.length).toBe(20);
    const p = pools[0];
    expect(p.address).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
    expect(p.baseToken.address).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
    expect(p.baseToken.symbol).toBeTruthy();
    expect(p.dex).toBeTruthy();
    expect(typeof p.liquidityUsd).toBe("number");
    expect(p.tx.h24.buys).toBeGreaterThanOrEqual(0);
  });
  it("parses a single pool, OHLCV (sorted), trades", () => {
    expect(P.parsePools(fx("pool"))[0].address).toBe("Fe7bpDYCs74GqiCUF14HwgUMToPKV1d9mDYVX5BTohFr");
    const c = P.parseOhlcv(fx("ohlcv-hour"));
    expect(c.length).toBeGreaterThan(10);
    for (let i = 1; i < c.length; i++) expect(c[i].t).toBeGreaterThan(c[i - 1].t);
    const t = P.parseTrades(fx("trades"));
    expect(t.length).toBeGreaterThan(0);
    expect(["buy", "sell"]).toContain(t[0].kind);
  });
  it("parses token info security + holder fields", () => {
    const ti = P.parseTokenInfo(fx("token-info"))!;
    expect(ti.address).toBe("2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM");
    expect(["yes", "no", "unknown"]).toContain(ti.mintAuthority);
    expect(ti.top10Pct === null || ti.top10Pct > 0).toBe(true);
  });
  it("parses batch token data and prices", () => {
    const m = P.parseTokensMulti(fx("tokens-multi"));
    expect(m.length).toBe(2);
    expect(m.find((x) => x.address.startsWith("So111"))?.priceUsd).toBeGreaterThan(1);
    expect(Object.keys(P.parseTokenPrices(fx("token-price"))).length).toBeGreaterThan(0);
  });
  it("parses core endpoints: markets, trending search, global, market_chart", () => {
    const mk = P.parseMarkets(fx("coins-markets"));
    expect(mk.length).toBeGreaterThan(10);
    expect(mk[0].symbol).toBe(mk[0].symbol.toUpperCase());
    const tr = P.parseTrendingSearch(fx("search-trending"));
    expect(tr.coinIds.length).toBeGreaterThan(0);
    expect(P.parseGlobal(fx("global")).totalMcapUsd).toBeGreaterThan(1e11);
    expect(P.parseMarketChart(fx("market-chart")).length).toBeGreaterThan(10);
  });
  it("missing data stays null, never zero; garbage input yields empty results", () => {
    const pools = P.parsePools({ data: [{ id: "solana_x", type: "pool", attributes: { address: "Fe7bpDYCs74GqiCUF14HwgUMToPKV1d9mDYVX5BTohFr", name: "A / B", reserve_in_usd: null, volume_usd: {}, transactions: {} } }] });
    expect(pools[0].liquidityUsd).toBeNull();
    expect(pools[0].volume.h24).toBeNull();
    expect(pools[0].tx.h1.buys).toBeNull();
    expect(P.parsePools(null)).toEqual([]);
    expect(P.parseOhlcv({})).toEqual([]);
    expect(P.parseTokenInfo({ data: null })).toBeNull();
    expect(P.parseMarkets({ error: "x" })).toEqual([]);
    expect(P.num("abc")).toBeNull();
    expect(P.num("0")).toBe(0);
  });
});
