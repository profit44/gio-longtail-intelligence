import crypto from "node:crypto";
import type { CgConfig } from "../cg/client";
import { effectiveMode } from "../cg/client";
import type { Pool, TokenInfo, Candle, Trade, MarketCoin } from "../cg/parse";
import * as D from "../data";
import { poolFeatures, type PoolFeatures } from "../engine/features";
import { opportunityScore, riskScore, confidence, verdict, VERDICT_TEXT, type Verdict } from "../engine/scoring";
import { getMintInfo, getActivity, getLargestAccounts, labelTransactions, type MintInfo, type RpcConfig, type ActivitySummary } from "../solana/rpc";
import type { Claim, Score, SourceRef } from "../types";
import { usd, pct, round } from "../engine/stats";

export const EXCLUDED_BASES = new Set(["So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v"]);
const STABLE_SYMBOLS = /^(USDC|USDT|USDS|PYUSD|USDG|USD1|FDUSD|DAI|EURC|SOL|WSOL)$/i;

export interface Step { n: number; name: string; status: "ok" | "partial" | "skipped" | "failed"; detail: string; ms: number }
export interface Card {
  what: string; why: Claim[]; whatChanged: Claim[]; evidence: Claim[]; risks: Claim[]; missing: string[]; monitorNext: string[];
}
export interface Candidate {
  pool: Pool; features: PoolFeatures; opportunity: Score; risk: Score & { flags: string[]; critical: string[] }; confidence: { score: number; evidence: string };
  verdict: Verdict; verdictText: string; origin: ("trending" | "new")[]; trendingOnCoinGecko: boolean;
  deep?: { tokenInfo: TokenInfo | null; mint: MintInfo | null; candles: Candle[]; trades: Trade[]; activity: ActivitySummary | null; crossCheck: number | null };
  card: Card; sources: SourceRef[];
}
export interface RadarScan {
  scanId: string; generatedAt: string; mode: string; durationMs: number;
  steps: Step[]; candidates: Candidate[]; listedMovers: (MarketCoin & { turnover: number | null; trending: boolean })[];
  regime: { mcapChange24h: number | null } | null; sources: SourceRef[]; warnings: string[];
}

function claim(kind: Claim["kind"], text: string, source?: SourceRef): Claim { return { kind, text, source }; }

async function step<T>(steps: Step[], n: number, name: string, fn: () => Promise<{ v: T; status?: Step["status"]; detail: string }>): Promise<T | null> {
  const t = Date.now();
  try { const r = await fn(); steps.push({ n, name, status: r.status || "ok", detail: r.detail, ms: Date.now() - t }); return r.v; }
  catch (e) { steps.push({ n, name, status: "failed", detail: (e as Error).message.slice(0, 160), ms: Date.now() - t }); return null; }
}

/** Cross-check CoinGecko's trade count with Solana: signatures per minute touching the pool account. 1 = perfect agreement. */
export function crossCheckRatio(pool: Pool, act: ActivitySummary | null): number | null {
  if (!act || act.perMinute === null || act.sampled < 10) return null;
  const t = pool.tx.h1; const gtPerMin = t.buys !== null && t.sells !== null ? (t.buys + t.sells) / 60 : null;
  if (!gtPerMin || gtPerMin <= 0) return null;
  return Math.min(gtPerMin, act.perMinute) / Math.max(gtPerMin, act.perMinute);
}

export function buildCard(c: Omit<Candidate, "card" | "sources">, refs: { list: SourceRef; info?: SourceRef; ohlcv?: SourceRef; trades?: SourceRef }): Card {
  const p = c.pool, f = c.features;
  const age = f.ageHours === null ? "unknown age" : f.ageHours < 48 ? `${f.ageHours.toFixed(1)}h old` : `${Math.round(f.ageHours / 24)}d old`;
  const what = `${p.baseToken.symbol ?? "?"} (${p.name}) on ${p.dex ?? "unknown DEX"}, ${age}, liquidity ${usd(p.liquidityUsd)}, FDV ${usd(p.fdvUsd)}.`;
  const top = [...c.opportunity.components].filter((x) => !x.missing).sort((a, b) => b.points / b.weight - a.points / a.weight).slice(0, 3);
  const why = top.map((x) => claim("ESTIMATE", `${x.label} ${Math.round((x.points / x.weight) * 100)}/100: ${x.evidence}.`, refs.list));
  why.push(claim("OPINION", VERDICT_TEXT[c.verdict]));
  const whatChanged: Claim[] = [
    claim("FACT", `Price ${pct(p.change.h1)} (1h), ${pct(p.change.h6)} (6h), ${pct(p.change.h24)} (24h).`, refs.list),
    claim("FACT", `Volume ${usd(p.volume.h1)} last hour vs ${usd(p.volume.h24 !== null ? p.volume.h24 / 24 : null)} average hour over 24h.`, refs.list),
  ];
  if (p.tx.h1.buys !== null && p.tx.h1.sells !== null) whatChanged.push(claim("FACT", `Last hour: ${p.tx.h1.buys} buys vs ${p.tx.h1.sells} sells by ${p.tx.h1.buyers ?? "?"} buyers / ${p.tx.h1.sellers ?? "?"} sellers.`, refs.list));
  const evidence: Claim[] = [
    claim("FACT", `24h volume ${usd(p.volume.h24)} on ${usd(p.liquidityUsd)} liquidity (turnover ${f.turnover24?.toFixed(1) ?? "n/a"}×).`, refs.list),
    claim("FACT", `${f.traders24?.toLocaleString("en-US") ?? "n/a"} trader wallets in 24h; ${f.tradesPerTrader24?.toFixed(1) ?? "n/a"} trades per wallet.`, refs.list),
  ];
  const d = c.deep;
  if (d?.tokenInfo) {
    const ti = d.tokenInfo;
    if (ti.holdersCount !== null) evidence.push(claim("FACT", `${ti.holdersCount.toLocaleString("en-US")} holders; top-10 hold ${ti.top10Pct?.toFixed(1) ?? "n/a"}%.`, refs.info));
    if (ti.gtScore !== null) evidence.push(claim("FACT", `CoinGecko on-chain trust score (GT score) ${ti.gtScore.toFixed(0)}/100.`, refs.info));
  }
  if (d?.mint) evidence.push(claim("FACT", `On-chain mint (${d.mint.program}): mint authority ${d.mint.mintAuthority ? "LIVE" : "revoked"}, freeze authority ${d.mint.freezeAuthority ? "LIVE" : "revoked"}${d.mint.extensions.length ? `, extensions: ${d.mint.extensions.join(", ")}` : ""}.`, { endpoint: "getAccountInfo (jsonParsed)", via: "solana-rpc", fetchedAt: new Date().toISOString() }));
  if (d?.crossCheck !== null && d?.crossCheck !== undefined && d.activity) evidence.push(claim("ESTIMATE", `Cross-check: CoinGecko reports ${(((p.tx.h1.buys ?? 0) + (p.tx.h1.sells ?? 0)) / 60).toFixed(1)} trades/min; Solana shows ${d.activity.perMinute?.toFixed(1)} signatures/min on the pool account (agreement ${Math.round(d.crossCheck * 100)}%).`, { endpoint: "getSignaturesForAddress", via: "solana-rpc", fetchedAt: new Date().toISOString() }));
  const risks = c.risk.flags.map((t) => claim("ESTIMATE", t));
  const topRisk = [...c.risk.components].sort((a, b) => b.points - a.points)[0];
  if (topRisk) risks.push(claim("OPINION", `Biggest measured risk: ${topRisk.label.toLowerCase()} (${topRisk.evidence}).`));
  const missing = [
    ...c.opportunity.components.filter((x) => x.missing).map((x) => `${x.label}: input missing`),
    ...c.risk.components.filter((x) => x.missing).map((x) => `${x.label}: ${x.evidence}`),
    "Team, tokenomics, unlock schedule and off-chain news are not in the data and were not assessed.",
  ];
  const monitorNext: string[] = [];
  if (p.liquidityUsd !== null) monitorNext.push(`Liquidity stays above ${usd(p.liquidityUsd * 0.7)} (−30% from now). A drop below that is a warning.`);
  if (p.tx.h1.buys !== null && p.tx.h1.sells !== null) monitorNext.push(`Buy share of trades (now ${Math.round((p.tx.h1.buys / Math.max(1, p.tx.h1.buys + p.tx.h1.sells)) * 100)}% in the last hour) does not collapse below 40%.`);
  if (d?.mint?.mintAuthority || d?.tokenInfo?.mintAuthority === "yes") monitorNext.push("Whether the mint authority is revoked. Until then, supply can be inflated.");
  if (f.volAccel1h !== null) monitorNext.push(`Volume acceleration (now ${f.volAccel1h.toFixed(1)}×) holds above 1.5× for the next 6 hours rather than a single spike.`);
  monitorNext.push("Re-scan in 6h: GIO's track record will score this discovery against the later price automatically.");
  return { what, why, whatChanged, evidence, risks, missing, monitorNext };
}

function dedupe(pools: { p: Pool; origin: "trending" | "new" }[]) {
  const m = new Map<string, { p: Pool; origin: ("trending" | "new")[] }>();
  for (const { p, origin } of pools) {
    const k = p.baseToken.address || p.address;
    const cur = m.get(k);
    if (!cur) m.set(k, { p, origin: [origin] });
    else { if (!cur.origin.includes(origin)) cur.origin.push(origin); if ((p.liquidityUsd ?? 0) > (cur.p.liquidityUsd ?? 0)) cur.p = p; }
  }
  return [...m.values()];
}

export function validPool(p: Pool): string | null {
  if (!p.baseToken.address) return "no base token";
  if (EXCLUDED_BASES.has(p.baseToken.address) || STABLE_SYMBOLS.test(p.baseToken.symbol || "")) return "major/stable base";
  if (p.liquidityUsd === null) return "missing liquidity";
  if (p.liquidityUsd < 5000) return "liquidity < $5K";
  if (p.volume.h24 === null || p.volume.h24 <= 0) return "no 24h volume";
  if (p.priceUsd === null) return "no price";
  return null;
}

/** The autonomous Long-Tail Opportunity Radar: discover → collect → validate → analyze → cross-check → assess → report. */
export async function runRadar(cfg: CgConfig, rpcCfg: RpcConfig, opts: { deepDives?: number; now?: number } = {}): Promise<RadarScan> {
  const started = Date.now();
  const steps: Step[] = []; const warnings: string[] = []; const sources: SourceRef[] = [];
  const mode = effectiveMode(cfg);
  const K = opts.deepDives ?? (mode === "pro" ? 6 : 3);

  const disc = await step(steps, 1, "Discover: Solana trending + new pools", async () => {
    const [t, n, t1] = await Promise.allSettled([D.fetchTrendingPools(cfg), D.fetchNewPools(cfg), D.fetchTrendingPools1h(cfg)]);
    const out: { p: Pool; origin: "trending" | "new" }[] = [];
    if (t1.status === "fulfilled") { sources.push(t1.value.ref); out.push(...t1.value.value.map((p) => ({ p, origin: "trending" as const }))); } else warnings.push(`trending_pools (1h) failed: ${(t1.reason as Error).message}`);
    if (t.status === "fulfilled") { sources.push(t.value.ref); out.push(...t.value.value.map((p) => ({ p, origin: "trending" as const }))); } else warnings.push(`trending_pools failed: ${(t.reason as Error).message}`);
    if (n.status === "fulfilled") { sources.push(n.value.ref); out.push(...n.value.value.map((p) => ({ p, origin: "new" as const }))); } else warnings.push(`new_pools failed: ${(n.reason as Error).message}`);
    if (!out.length) throw new Error("no pools returned by CoinGecko");
    return { v: { out, listRef: t.status === "fulfilled" ? t.value.ref : (n as PromiseFulfilledResult<any>).value.ref, newRef: n.status === "fulfilled" ? n.value.ref : null }, status: t.status === "fulfilled" && n.status === "fulfilled" ? "ok" : "partial", detail: `${out.length} pools (${t.status === "fulfilled" ? t.value.value.length : 0} trending 24h, ${t1.status === "fulfilled" ? t1.value.value.length : 0} trending 1h, ${n.status === "fulfilled" ? n.value.value.length : 0} new)` };
  });

  const ctx = await step(steps, 2, "Collect market context: CoinGecko trending searches, Solana listings, global", async () => {
    const [ts, mk, gl] = await Promise.allSettled([D.fetchTrendingSearch(cfg), D.fetchSolanaMarkets(cfg), D.fetchGlobal(cfg)]);
    for (const r of [ts, mk, gl]) if (r.status === "fulfilled") sources.push(r.value.ref); else warnings.push(`context call failed: ${(r.reason as Error).message}`);
    const ok = [ts, mk, gl].filter((r) => r.status === "fulfilled").length;
    return { v: { trending: ts.status === "fulfilled" ? ts.value.value : null, markets: mk.status === "fulfilled" ? mk.value.value : [], global: gl.status === "fulfilled" ? gl.value.value : null }, status: ok === 3 ? "ok" : ok ? "partial" : "failed", detail: `${ok}/3 context calls succeeded` };
  });

  const trendIds = new Set(ctx?.trending?.coinIds || []);
  const trendSyms = new Set(ctx?.trending?.symbols || []);
  const isTrending = (p: Pool) => (p.baseToken.coingeckoId ? trendIds.has(p.baseToken.coingeckoId) : false) || trendSyms.has((p.baseToken.symbol || "").toUpperCase());

  const valid = await step(steps, 3, "Validate data quality", async () => {
    const all = dedupe(disc?.out || []);
    const rejected: Record<string, number> = {};
    const keep = all.filter(({ p }) => { const r = validPool(p); if (r) rejected[r] = (rejected[r] || 0) + 1; return !r; });
    return { v: keep, detail: `${keep.length} of ${all.length} unique tokens kept; rejected: ${Object.entries(rejected).map(([k, v]) => `${v} ${k}`).join(", ") || "none"}` };
  }) || [];

  const now = opts.now ?? Date.now();
  let scored = valid.map(({ p, origin }) => {
    const features = poolFeatures(p, now);
    const trendingOnCoinGecko = isTrending(p);
    return { p, origin, features, trendingOnCoinGecko, opportunity: opportunityScore(p, features, { trendingOnCoinGecko }) };
  }).sort((a, b) => b.opportunity.score - a.opportunity.score);
  steps.push({ n: 4, name: "Analyze liquidity + volume (all candidates)", status: scored.length ? "ok" : "skipped", detail: `${scored.length} candidates scored on volume acceleration, breadth, depth, momentum, attention gap`, ms: 0 });

  const deep = new Map<string, NonNullable<Candidate["deep"]> & { refs: { info?: SourceRef; ohlcv?: SourceRef; trades?: SourceRef } }>();
  await step(steps, 5, `Deep-dive top ${Math.min(K, scored.length)}: price history, trades, security`, async () => {
    let ok = 0, partial = 0;
    for (const s of scored.slice(0, K)) {
      const [info, ohlcv, trades] = await Promise.allSettled([D.fetchTokenInfo(cfg, s.p.baseToken.address), D.fetchOhlcv(cfg, s.p.address, "hour", 48), D.fetchTrades(cfg, s.p.address)]);
      const [mint, act] = await Promise.allSettled([getMintInfo(rpcCfg, s.p.baseToken.address), getActivity(rpcCfg, s.p.address, 200)]);
      const fails = [info, ohlcv, trades, mint, act].filter((r) => r.status === "rejected").length;
      fails ? partial++ : ok++;
      for (const r of [info, ohlcv, trades]) if (r.status === "fulfilled") sources.push(r.value.ref);
      const activity = act.status === "fulfilled" ? act.value : null;
      deep.set(s.p.address, {
        tokenInfo: info.status === "fulfilled" ? info.value.value : null, mint: mint.status === "fulfilled" ? mint.value : null,
        candles: ohlcv.status === "fulfilled" ? ohlcv.value.value : [], trades: trades.status === "fulfilled" ? trades.value.value : [],
        activity, crossCheck: crossCheckRatio(s.p, activity),
        refs: { info: info.status === "fulfilled" ? info.value.ref : undefined, ohlcv: ohlcv.status === "fulfilled" ? ohlcv.value.ref : undefined, trades: trades.status === "fulfilled" ? trades.value.ref : undefined },
      });
    }
    return { v: null, status: partial ? "partial" : "ok", detail: `${ok} complete, ${partial} with some data missing` };
  });
  steps.push({ n: 6, name: "Analyze price history (hourly OHLCV volatility, drawdown)", status: [...deep.values()].some((d) => d.candles.length) ? "ok" : "skipped", detail: `${[...deep.values()].filter((d) => d.candles.length).length} pools with ≥1 candle`, ms: 0 });
  steps.push({ n: 7, name: "Evaluate security (mint/freeze authority, Token-2022 extensions, honeypot, holders)", status: [...deep.values()].some((d) => d.mint || d.tokenInfo) ? "ok" : "skipped", detail: `${[...deep.values()].filter((d) => d.mint).length} mints read on-chain, ${[...deep.values()].filter((d) => d.tokenInfo).length} CoinGecko token-info records`, ms: 0 });
  steps.push({ n: 8, name: "Cross-check on Solana (pool signature rate vs CoinGecko trade count)", status: [...deep.values()].some((d) => d.crossCheck !== null) ? "ok" : "partial", detail: `${[...deep.values()].filter((d) => d.crossCheck !== null).length} pools cross-checked`, ms: 0 });

  const listRef = disc?.listRef || { endpoint: "trendingPools", via: "n/a", fetchedAt: new Date().toISOString() };
  const candidates: Candidate[] = scored.map((s) => {
    const d = deep.get(s.p.address);
    const risk = riskScore({ pool: s.p, features: s.features, tokenInfo: d?.tokenInfo, mint: d?.mint, candles: d?.candles, trades: d?.trades, staleData: sources.some((x) => x.stale) });
    const conf = confidence(risk, d?.crossCheck ?? null);
    const v = verdict(s.opportunity.score, risk.score, { deepDived: Boolean(d && (d.mint || d.tokenInfo)), critical: risk.critical });
    const base = { pool: s.p, features: s.features, opportunity: s.opportunity, risk, confidence: conf, verdict: v, verdictText: VERDICT_TEXT[v], origin: s.origin, trendingOnCoinGecko: s.trendingOnCoinGecko, deep: d ? { tokenInfo: d.tokenInfo, mint: d.mint, candles: d.candles, trades: d.trades.slice(0, 0), activity: d.activity, crossCheck: d.crossCheck } : undefined };
    // keep trades out of the payload (size); they were used for scoring above
    const card = buildCard({ ...base, deep: d }, { list: s.origin.includes("trending") ? listRef : disc?.newRef || listRef, ...d?.refs });
    return { ...base, card, sources: [listRef, ...(d ? Object.values(d.refs).filter(Boolean) as SourceRef[] : [])] };
  });
  steps.push({ n: 9, name: "Generate evidence-based assessment", status: candidates.length ? "ok" : "skipped", detail: `${candidates.filter((c) => c.verdict === "RESEARCH").length} RESEARCH, ${candidates.filter((c) => c.verdict === "HIGH-RISK MOMENTUM").length} HIGH-RISK MOMENTUM, ${candidates.filter((c) => c.verdict === "WATCH").length} WATCH, ${candidates.filter((c) => c.verdict === "NOISE").length} NOISE`, ms: 0 });

  const listedMovers = (ctx?.markets || [])
    .filter((m) => m.rank !== null && m.rank > 150 && !STABLE_SYMBOLS.test(m.symbol))
    .map((m) => ({ ...m, turnover: m.volume !== null && m.marketCap ? round(m.volume / m.marketCap, 3) : null, trending: trendIds.has(m.id) }))
    .sort((a, b) => (b.turnover ?? 0) - (a.turnover ?? 0)).slice(0, 12);

  const scanId = crypto.createHash("sha256").update(`${started}|${candidates.map((c) => c.pool.address).join(",")}`).digest("hex").slice(0, 16);
  steps.push({ n: 10, name: "Produce final research report", status: "ok", detail: `scan ${scanId}: ${candidates.length} candidates, ${listedMovers.length} listed long-tail movers`, ms: 0 });
  return { scanId, generatedAt: new Date().toISOString(), mode, durationMs: Date.now() - started, steps, candidates, listedMovers, regime: ctx?.global ? { mcapChange24h: ctx.global.mcapChange24h } : null, sources, warnings };
}

export function hashReport(obj: unknown): string { return crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex"); }
