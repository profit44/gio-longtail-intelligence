import type { CgConfig } from "../cg/client";
import { effectiveMode } from "../cg/client";
import type { Pool, TokenInfo, Candle } from "../cg/parse";
import * as D from "../data";
import { poolFeatures } from "../engine/features";
import { opportunityScore, riskScore, confidence, verdict, VERDICT_TEXT } from "../engine/scoring";
import { getMintInfo, getActivity, getLargestAccounts, labelTransactions, isSolanaAddress, type RpcConfig, type MintInfo, type ActivitySummary } from "../solana/rpc";
import { buildCard, crossCheckRatio, hashReport, type Step, type Card } from "./pipeline";
import type { Claim, Score, SourceRef } from "../types";
import { usd, pct, stdev, logReturns, maxDrawdownPct, round } from "../engine/stats";

export interface ResearchReport {
  reportId: string; generatedAt: string; mode: string; durationMs: number;
  subject: { pool: string; token: string; symbol: string | null; name: string | null; dex: string | null; image: string | null };
  verdict: string; verdictText: string;
  opportunity: Score; risk: Score & { flags: string[]; critical: string[] }; confidence: { score: number; evidence: string };
  card: Card; claims: Claim[];
  markets: { pool: string; dex: string | null; name: string; liquidityUsd: number | null; volume24: number | null; priceUsd: number | null; deviationPct: number | null }[];
  candles: Candle[]; daily: Candle[]; history30d: { t: number; price: number }[];
  onchain: { mint: MintInfo | null; topHolders: { top1Pct: number | null; top10Pct: number | null; list: { address: string; pct: number | null }[]; error?: string } | null; largest: { top10Pct: number | null; top1Pct: number | null; error?: string } | null; poolActivity: ActivitySummary | null; sampleTx: { sig: string; dex: string[]; ok: boolean; feeSol: number | null }[] };
  tokenInfo: TokenInfo | null; steps: Step[]; sources: SourceRef[]; warnings: string[];
  hash: string; // sha256 of the canonical evidence payload: anchor this on Solana devnet
}

const solRef = (endpoint: string): SourceRef => ({ endpoint, via: "solana-rpc", fetchedAt: new Date().toISOString() });

export async function researchPool(cfg: CgConfig, rpcCfg: RpcConfig, poolAddress: string): Promise<ResearchReport> {
  if (!isSolanaAddress(poolAddress)) throw Object.assign(new Error("invalid pool address"), { status: 400 });
  const started = Date.now(); const steps: Step[] = []; const sources: SourceRef[] = []; const warnings: string[] = [];
  const t = () => Date.now();
  let s0 = t();
  const poolR = await D.fetchPool(cfg, poolAddress);
  const pool: Pool | null = poolR.value;
  if (!pool) throw Object.assign(new Error("pool not found on CoinGecko"), { status: 404 });
  sources.push(poolR.ref);
  steps.push({ n: 1, name: "Discover: resolve pool + base token", status: "ok", detail: `${pool.name} on ${pool.dex}`, ms: t() - s0 });

  s0 = t();
  const [info, hourly, daily, trades, tokenPools, trend] = await Promise.allSettled([
    D.fetchTokenInfo(cfg, pool.baseToken.address), D.fetchOhlcv(cfg, poolAddress, "hour", 72), D.fetchOhlcv(cfg, poolAddress, "day", 30),
    D.fetchTrades(cfg, poolAddress), D.fetchTokenPools(cfg, pool.baseToken.address), D.fetchTrendingSearch(cfg),
  ]);
  const okN = [info, hourly, daily, trades, tokenPools, trend].filter((r) => r.status === "fulfilled").length;
  for (const r of [info, hourly, daily, trades, tokenPools, trend]) if (r.status === "fulfilled") sources.push(r.value.ref); else warnings.push((r.reason as Error).message);
  steps.push({ n: 2, name: "Collect market data (token info, hourly + daily OHLCV, trades, all pools, trending)", status: okN === 6 ? "ok" : okN ? "partial" : "failed", detail: `${okN}/6 CoinGecko calls succeeded`, ms: t() - s0 });
  const tokenInfo = info.status === "fulfilled" ? info.value.value : null;
  const candles = hourly.status === "fulfilled" ? hourly.value.value : [];
  const dailyC = daily.status === "fulfilled" ? daily.value.value : [];
  const tradeList = trades.status === "fulfilled" ? trades.value.value : [];
  const pools = tokenPools.status === "fulfilled" ? tokenPools.value.value : [];

  const f = poolFeatures(pool);
  steps.push({ n: 3, name: "Validate data quality", status: f.completeness >= 0.8 ? "ok" : "partial", detail: `${Math.round(f.completeness * 100)}% of required pool fields present; ${candles.length} hourly candles, ${dailyC.length} daily candles, ${tradeList.length} trades`, ms: 0 });

  // cross-market comparison: same token across DEX pools
  const deep = pools.filter((p) => p.liquidityUsd !== null && p.liquidityUsd > 1000 && p.priceUsd !== null);
  const totalLiq = deep.reduce((s, p) => s + (p.liquidityUsd || 0), 0);
  const wPrice = totalLiq > 0 ? deep.reduce((s, p) => s + (p.priceUsd || 0) * (p.liquidityUsd || 0), 0) / totalLiq : null;
  const markets = deep.slice(0, 10).map((p) => ({ pool: p.address, dex: p.dex, name: p.name, liquidityUsd: p.liquidityUsd, volume24: p.volume.h24, priceUsd: p.priceUsd, deviationPct: wPrice && p.priceUsd ? round(((p.priceUsd - wPrice) / wPrice) * 100, 2) : null }));
  const maxDev = markets.reduce((m, x) => Math.max(m, Math.abs(x.deviationPct ?? 0)), 0);
  steps.push({ n: 4, name: "Analyze liquidity (depth, fragmentation across DEXes)", status: pools.length ? "ok" : "partial", detail: `${deep.length} pools with >$1K liquidity, total ${usd(totalLiq)}; this pool holds ${totalLiq ? Math.round(((pool.liquidityUsd || 0) / totalLiq) * 100) : "?"}%; max price deviation ${maxDev.toFixed(2)}%`, ms: 0 });
  steps.push({ n: 5, name: "Analyze volume (acceleration, breadth, repetitive flow)", status: "ok", detail: `1h accel ${f.volAccel1h?.toFixed(2) ?? "n/a"}×, ${f.traders24 ?? "n/a"} traders/24h, ${f.tradesPerTrader24?.toFixed(1) ?? "n/a"} trades/wallet`, ms: 0 });
  const closes = candles.map((c) => c.c);
  const sd = stdev(logReturns(closes));
  steps.push({ n: 6, name: "Analyze price history", status: candles.length >= 12 ? "ok" : "partial", detail: candles.length >= 12 ? `hourly σ ${((sd ?? 0) * 100).toFixed(2)}%, 72h max drawdown ${maxDrawdownPct(closes).toFixed(1)}%` : "not enough candles", ms: 0 });

  s0 = t();
  const [mint, act] = await Promise.allSettled([getMintInfo(rpcCfg, pool.baseToken.address), getActivity(rpcCfg, poolAddress, 200)]);
  const mintInfo = mint.status === "fulfilled" ? mint.value : null;
  const activity = act.status === "fulfilled" ? act.value : null;
  // Paid plans only: CoinGecko top_holders gives holder-level concentration (keyless/demo skip it, no wasted call).
  let topHolders: ResearchReport["onchain"]["topHolders"] = null;
  if (effectiveMode(cfg) === "pro") {
    try {
      const th = await D.fetchTopHolders(cfg, pool.baseToken.address); sources.push(th.ref);
      const list = th.value.slice(0, 10);
      const known = list.filter((h) => h.pct !== null);
      topHolders = { top1Pct: list[0]?.pct ?? null, top10Pct: known.length ? round(known.reduce((a, h) => a + (h.pct || 0), 0), 2) : null, list };
    } catch (e) { topHolders = { top1Pct: null, top10Pct: null, list: [], error: (e as Error).message }; warnings.push(`top_holders: ${(e as Error).message}`); }
  }
  let largest: ResearchReport["onchain"]["largest"] = null;
  try { const l = await getLargestAccounts(rpcCfg, pool.baseToken.address, mintInfo?.supply ?? null); largest = { top10Pct: l.top10Pct, top1Pct: l.top1Pct }; }
  catch (e) { largest = { top10Pct: null, top1Pct: null, error: (e as Error).message }; }
  const sampleTx = activity ? (await labelTransactions(rpcCfg, activity.signatures.filter((x) => !x.err).slice(0, 3).map((x) => x.sig))).map((x) => ({ sig: x.sig, dex: x.dex, ok: x.ok, feeSol: x.feeSol })) : [];
  const risk = riskScore({ pool, features: f, tokenInfo, mint: mintInfo, holdersTop10Pct: topHolders?.top10Pct ?? null, rpcTop10Pct: largest?.top10Pct ?? null, candles, trades: tradeList, staleData: sources.some((s) => s.stale) });
  steps.push({ n: 7, name: "Evaluate security risks", status: mintInfo || tokenInfo ? "ok" : "failed", detail: `${risk.flags.length} risk flags, ${risk.critical.length} critical (${risk.critical.join(", ") || "none"})`, ms: t() - s0 });
  const xc = crossCheckRatio(pool, activity);
  steps.push({ n: 8, name: "Cross-check Solana on-chain information", status: mintInfo && activity ? "ok" : "partial", detail: `mint ${mintInfo ? "read" : "unavailable"}; pool activity ${activity ? `${activity.sampled} signatures` : "unavailable"}; largest accounts ${largest?.error ? "unavailable (" + largest.error + ")" : "read"}; ${sampleTx.length} transactions decoded`, ms: 0 });

  const trendingOnCoinGecko = trend.status === "fulfilled" ? (pool.baseToken.coingeckoId ? trend.value.value.coinIds.includes(pool.baseToken.coingeckoId) : false) || trend.value.value.symbols.includes((pool.baseToken.symbol || "").toUpperCase()) : false;
  const opportunity = opportunityScore(pool, f, { trendingOnCoinGecko });
  const conf = confidence(risk, xc);
  const v = verdict(opportunity.score, risk.score, { deepDived: true, critical: risk.critical });
  const card = buildCard({ pool, features: f, opportunity, risk, confidence: conf, verdict: v, verdictText: VERDICT_TEXT[v], origin: [], trendingOnCoinGecko, deep: { tokenInfo, mint: mintInfo, candles, trades: tradeList, activity, crossCheck: xc } }, { list: poolR.ref, info: info.status === "fulfilled" ? info.value.ref : undefined });
  steps.push({ n: 9, name: "Generate evidence-based assessment", status: "ok", detail: `${v}: opportunity ${opportunity.score}, risk ${risk.score}, confidence ${conf.score}`, ms: 0 });

  let history30d: { t: number; price: number }[] = [];
  if (pool.baseToken.coingeckoId) {
    try { const h = await D.fetchMarketChart(cfg, pool.baseToken.coingeckoId, 30); sources.push(h.ref); history30d = h.value.filter((_, i) => i % 6 === 0).map((x) => ({ t: x.t, price: x.price })); } catch (e) { warnings.push(`market_chart: ${(e as Error).message}`); }
  }

  const claims: Claim[] = [
    { kind: "FACT", text: `Price ${usd(pool.priceUsd)}; liquidity ${usd(pool.liquidityUsd)}; FDV ${usd(pool.fdvUsd)}; 24h volume ${usd(pool.volume.h24)}.`, source: poolR.ref },
    { kind: "FACT", text: `Change ${pct(pool.change.h1)} 1h, ${pct(pool.change.h6)} 6h, ${pct(pool.change.h24)} 24h.`, source: poolR.ref },
  ];
  if (dailyC.length >= 2) claims.push({ kind: "FACT", text: `${dailyC.length}-day range ${usd(Math.min(...dailyC.map((c) => c.l)))} – ${usd(Math.max(...dailyC.map((c) => c.h)))}; now ${pct(((dailyC.at(-1)!.c - dailyC[0].o) / dailyC[0].o) * 100)} since the first daily candle.`, source: daily.status === "fulfilled" ? daily.value.ref : undefined });
  if (markets.length > 1) claims.push({ kind: "FACT", text: `Trades in ${deep.length} pools; the deepest holds ${usd(Math.max(...deep.map((p) => p.liquidityUsd || 0)))}. Max price gap between pools ${maxDev.toFixed(2)}%.`, source: tokenPools.status === "fulfilled" ? tokenPools.value.ref : undefined });
  if (maxDev > 3) claims.push({ kind: "ESTIMATE", text: `A ${maxDev.toFixed(1)}% price gap between pools suggests thin, fragmented liquidity or a stale pool.` });
  if (topHolders?.top10Pct != null) claims.push({ kind: "FACT", text: `CoinGecko top_holders: the 10 largest holders own ${topHolders.top10Pct.toFixed(1)}% of supply; the largest holds ${topHolders.top1Pct?.toFixed(1) ?? "n/a"}%.`, source: sources.find((x) => x.endpoint === "topHolders") });
  if (largest?.top10Pct != null) claims.push({ kind: "ESTIMATE", text: `On-chain top-10 token accounts hold ${largest.top10Pct.toFixed(1)}% of supply (accounts include pool vaults and exchanges, so this overstates individual concentration).`, source: solRef("getTokenLargestAccounts") });
  if (sampleTx.length) claims.push({ kind: "FACT", text: `Decoded ${sampleTx.length} recent pool transactions on Solana: programs ${[...new Set(sampleTx.flatMap((x) => x.dex))].join(", ") || "none of the labelled DEXes"}.`, source: solRef("getTransaction") });
  claims.push({ kind: "OPINION", text: VERDICT_TEXT[v] });

  const evidencePayload = { pool: pool.address, token: pool.baseToken.address, at: new Date().toISOString(), verdict: v, opportunity: opportunity.score, risk: risk.score, confidence: conf.score, flags: risk.critical, sources: sources.map((s) => `${s.endpoint}@${s.fetchedAt}`) };
  const hash = hashReport(evidencePayload);
  steps.push({ n: 10, name: "Produce final research report", status: "ok", detail: `report hash ${hash.slice(0, 16)}… (anchor it on Solana devnet from the report page)`, ms: 0 });
  return {
    reportId: hash.slice(0, 16), generatedAt: evidencePayload.at, mode: effectiveMode(cfg), durationMs: Date.now() - started,
    subject: { pool: pool.address, token: pool.baseToken.address, symbol: pool.baseToken.symbol, name: tokenInfo?.name ?? pool.baseToken.name, dex: pool.dex, image: tokenInfo?.image ?? pool.baseToken.image },
    verdict: v, verdictText: VERDICT_TEXT[v], opportunity, risk, confidence: conf, card, claims, markets, candles, daily: dailyC, history30d,
    onchain: { mint: mintInfo, topHolders, largest, poolActivity: activity, sampleTx }, tokenInfo, steps, sources, warnings, hash,
  };
}
