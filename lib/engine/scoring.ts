import type { Pool, TokenInfo, Candle, Trade } from "../cg/parse";
import type { MintInfo } from "../solana/rpc";
import type { PoolFeatures } from "./features";
import type { Score, ScoreComponent } from "../types";
import { clamp, round, usd, pct, stdev, logReturns, maxDrawdownPct } from "./stats";

/**
 * OPPORTUNITY (attention) SCORE, 0-100. "Is something unusual happening that the market may not have noticed yet?"
 * It is NOT a prediction or a buy signal. Weights are fixed and published in /method.
 */
export const OPP_WEIGHTS = { volumeAccel: 25, breadth: 20, depth: 15, momentum: 20, attentionGap: 10, completeness: 10 } as const;

export function opportunityScore(p: Pool, f: PoolFeatures, ctx: { trendingOnCoinGecko: boolean }): Score {
  const c: ScoreComponent[] = [];
  const add = (key: keyof typeof OPP_WEIGHTS, label: string, value: number | null, evidence: string) => {
    const w = OPP_WEIGHTS[key];
    c.push({ key, label, weight: w, value: value === null ? null : round(value, 3), points: value === null ? 0 : round(w * clamp(value), 1), evidence, missing: value === null });
  };
  const accel = f.volAccel1h !== null && f.volAccel6h !== null ? Math.max(f.volAccel1h, f.volAccel6h) : f.volAccel1h ?? f.volAccel6h;
  add("volumeAccel", "Volume acceleration", accel === null ? null : clamp((accel - 1) / 2),
    accel === null ? "1h/6h volume missing" : `last-1h volume runs at ${f.volAccel1h?.toFixed(2) ?? "n/a"}× and last-6h at ${f.volAccel6h?.toFixed(2) ?? "n/a"}× the 24h hourly average (1× = normal, ≥3× = full points)`);
  let breadth: number | null = null;
  if (f.traders24 !== null) {
    const base = clamp(Math.log10(Math.max(1, f.traders24)) / 4); // 10k traders = 1
    const repetitivePenalty = f.tradesPerTrader24 !== null && f.tradesPerTrader24 > 8 ? clamp((f.tradesPerTrader24 - 8) / 12) : 0;
    breadth = clamp(base - 0.6 * repetitivePenalty);
  }
  add("breadth", "Organic participation", breadth, f.traders24 === null ? "trader counts missing" : `${f.traders24.toLocaleString("en-US")} buyer+seller wallets in 24h, ${f.tradesPerTrader24?.toFixed(1) ?? "n/a"} trades per wallet (>8 is penalised as repetitive flow)`);
  add("depth", "Liquidity depth", p.liquidityUsd === null ? null : clamp((Math.log10(Math.max(1, p.liquidityUsd)) - 4) / 2), p.liquidityUsd === null ? "liquidity missing" : `pool liquidity ${usd(p.liquidityUsd)} ($10K = 0, $1M = full points)`);
  let mom: number | null = null;
  const { h1, h6, h24 } = p.change;
  if (h6 !== null && h24 !== null) {
    const positive = (h6 > 0 ? 0.4 : 0) + (h24 > 0 ? 0.3 : 0) + (h1 !== null && h1 > -5 ? 0.3 : 0);
    const overextended = h24 > 300 || (h1 !== null && h1 > 80) ? 0.5 : 0; // parabolic moves are risk, not opportunity
    const sellPressure = f.buyShare1h !== null && f.buyShare1h < 0.35 ? 0.4 : 0; // most recent trades are sells
    mom = clamp(positive - overextended - sellPressure);
  }
  add("momentum", "Momentum consistency", mom, `price change 1h ${pct(h1)}, 6h ${pct(h6)}, 24h ${pct(h24)}; buy share of last-hour trades ${f.buyShare1h === null ? "n/a" : `${Math.round(f.buyShare1h * 100)}%`} (aligned positive windows score; >300%/24h or >80%/1h = overextended; <35% buys = sell pressure)`);
  const small = p.fdvUsd !== null ? p.fdvUsd < 100e6 : null;
  add("attentionGap", "Attention gap", small === null ? null : (ctx.trendingOnCoinGecko ? 0 : 1) * (small ? 1 : 0.4),
    `${ctx.trendingOnCoinGecko ? "already in CoinGecko's trending searches" : "not in CoinGecko's top trending searches"}; FDV ${usd(p.fdvUsd)} (${small ? "long-tail size" : "large cap"})`);
  add("completeness", "Data completeness", f.completeness, `${Math.round(f.completeness * 100)}% of the 10 required pool fields were present`);
  return { score: Math.round(c.reduce((s, x) => s + x.points, 0)), components: c, method: "sum of weighted components; missing inputs score 0" };
}

/** RISK SCORE, 0-100 (higher = riskier). Unknown inputs are scored as moderately risky (0.5), never as safe. */
export const RISK_WEIGHTS = { liquidity: 20, volumeReliability: 20, volatility: 15, concentration: 15, security: 20, age: 5, freshness: 5 } as const;

/** Critical flags: any one of these blocks a RESEARCH verdict regardless of the scores. */
export const CRITICAL = ["mint-authority", "freeze-authority", "risky-extension", "honeypot", "thin-liquidity", "concentrated-holders"] as const;
/** Top-10 holder share above this is a critical flag (added in rules v2). */
export const CONCENTRATION_CRITICAL_PCT = 60;
/**
 * Scoring rules version, stamped on every new ledger record. Past records keep the rules they were made with.
 *  v1 (2026-12-02): initial rules.
 *  v2 (2026-12-03): top-10 holder share > 60% becomes a critical flag (blocks RESEARCH).
 */
export const RULES_VERSION = "v2-2026-12-03";

export interface RiskInputs {
  pool: Pool; features: PoolFeatures; tokenInfo?: TokenInfo | null; mint?: MintInfo | null; rpcTop10Pct?: number | null; holdersTop10Pct?: number | null;
  candles?: Candle[]; trades?: Trade[]; staleData?: boolean;
}

export function riskScore(x: RiskInputs): Score & { flags: string[]; critical: string[] } {
  const c: ScoreComponent[] = [];
  const flags: string[] = [];
  const critical: string[] = [];
  const add = (key: keyof typeof RISK_WEIGHTS, label: string, value: number | null, evidence: string) => {
    const w = RISK_WEIGHTS[key];
    const v = value === null ? 0.5 : clamp(value);
    c.push({ key, label, weight: w, value: value === null ? null : round(value, 3), points: round(w * v, 1), evidence: value === null ? `${evidence} (unknown → scored 0.5)` : evidence, missing: value === null });
  };
  const { pool: p, features: f } = x;
  const L = p.liquidityUsd;
  add("liquidity", "Liquidity risk", L === null ? null : L < 10e3 ? 1 : L < 50e3 ? 0.75 : L < 250e3 ? 0.45 : L < 1e6 ? 0.2 : 0.05, `liquidity ${usd(L)}; FDV/liquidity ${f.fdvToLiquidity?.toFixed(0) ?? "n/a"}×`);
  if (L !== null && L < 20e3) critical.push("thin-liquidity");
  if (L !== null && L < 50e3) flags.push(`Thin liquidity (${usd(L)}): a few thousand dollars can move the price sharply.`);
  if (f.fdvToLiquidity !== null && f.fdvToLiquidity > 200) flags.push(`FDV is ${f.fdvToLiquidity.toFixed(0)}× pool liquidity: the quoted valuation cannot be exited at that price.`);

  // volume reliability: turnover, repetitive flow, wallet concentration in recent trades
  let vr: number | null = null; const vrEv: string[] = [];
  if (f.turnover24 !== null) { vr = f.turnover24 > 30 ? 0.8 : f.turnover24 > 10 ? 0.5 : f.turnover24 > 3 ? 0.25 : 0.1; vrEv.push(`24h volume is ${f.turnover24.toFixed(1)}× liquidity`); }
  if (f.tradesPerTrader24 !== null) { const t = f.tradesPerTrader24 > 20 ? 0.9 : f.tradesPerTrader24 > 8 ? 0.5 : 0.1; vr = vr === null ? t : Math.max(vr, t); vrEv.push(`${f.tradesPerTrader24.toFixed(1)} trades per wallet`); }
  let topWalletShare: number | null = null;
  if (x.trades && x.trades.length >= 20) {
    const counts = new Map<string, number>();
    for (const t of x.trades) if (t.wallet) counts.set(t.wallet, (counts.get(t.wallet) || 0) + 1);
    const top = Math.max(0, ...counts.values());
    topWalletShare = top / x.trades.length;
    const anomalous = x.trades.filter((t) => t.anomalous).length;
    vrEv.push(`top wallet made ${(topWalletShare * 100).toFixed(0)}% of the last ${x.trades.length} trades${anomalous ? `, ${anomalous} flagged anomalous by CoinGecko` : ""}`);
    const tw = topWalletShare > 0.3 ? 0.9 : topWalletShare > 0.15 ? 0.5 : 0.1;
    vr = vr === null ? tw : Math.max(vr, tw);
  }
  add("volumeReliability", "Volume reliability (wash-trading indicators)", vr, vrEv.join("; ") || "no volume data");
  if (f.tradesPerTrader24 !== null && f.tradesPerTrader24 > 20) flags.push(`Repetitive flow: ${f.tradesPerTrader24.toFixed(0)} trades per wallet in 24h is consistent with bots or wash trading (indicator, not proof).`);
  if (topWalletShare !== null && topWalletShare > 0.3) flags.push(`One wallet made ${(topWalletShare * 100).toFixed(0)}% of recent trades.`);

  // volatility from hourly candles, else from 24h change
  let vol: number | null = null; let volEv = "";
  if (x.candles && x.candles.length >= 12) {
    const closes = x.candles.map((k) => k.c);
    const sd = stdev(logReturns(closes));
    const mdd = maxDrawdownPct(closes);
    if (sd !== null) { vol = clamp(sd / 0.15); volEv = `hourly log-return σ ${(sd * 100).toFixed(1)}% over ${closes.length} candles; max drawdown ${mdd.toFixed(1)}%`; if (sd > 0.12) flags.push(`Extreme volatility: hourly σ ${(sd * 100).toFixed(1)}%. Moves of ±25% within a few hours are routine here.`); }
  } else if (p.change.h24 !== null) { vol = clamp(Math.abs(p.change.h24) / 200); volEv = `24h change ${pct(p.change.h24)} (no candles; coarse proxy)`; }
  add("volatility", "Price volatility", vol, volEv || "no price history");

  // concentration: CoinGecko holder distribution first, on-chain largest accounts second
  const top10 = x.holdersTop10Pct ?? x.tokenInfo?.top10Pct ?? x.rpcTop10Pct ?? null;
  const conSrc = x.holdersTop10Pct != null ? "CoinGecko top_holders" : x.tokenInfo?.top10Pct != null ? "CoinGecko token info holder distribution" : x.rpcTop10Pct != null ? "Solana getTokenLargestAccounts (includes pool/vault accounts)" : "";
  add("concentration", "Holder concentration", top10 === null ? null : top10 > 60 ? 1 : top10 > 40 ? 0.7 : top10 > 25 ? 0.4 : 0.15, top10 === null ? "holder distribution unavailable" : `top-10 holders own ${top10.toFixed(1)}% (${conSrc})`);
  if (top10 !== null && top10 > 40) flags.push(`Concentrated supply: top-10 holders own ${top10.toFixed(1)}%.`);
  if (top10 !== null && top10 > CONCENTRATION_CRITICAL_PCT) critical.push("concentrated-holders");

  // security: mint/freeze authority (RPC is ground truth; CoinGecko flag is fallback), risky Token-2022 extensions, honeypot flag
  let sec: number | null = null; const secEv: string[] = [];
  const mintLive = x.mint ? x.mint.mintAuthority !== null : x.tokenInfo ? (x.tokenInfo.mintAuthority === "yes" ? true : x.tokenInfo.mintAuthority === "no" ? false : null) : null;
  const freezeLive = x.mint ? x.mint.freezeAuthority !== null : x.tokenInfo ? (x.tokenInfo.freezeAuthority === "yes" ? true : x.tokenInfo.freezeAuthority === "no" ? false : null) : null;
  if (mintLive !== null || freezeLive !== null) {
    sec = (mintLive ? 0.5 : 0) + (freezeLive ? 0.4 : 0);
    secEv.push(`mint authority ${mintLive === null ? "unknown" : mintLive ? "LIVE" : "revoked"}, freeze authority ${freezeLive === null ? "unknown" : freezeLive ? "LIVE" : "revoked"} (${x.mint ? "Solana RPC" : "CoinGecko token info"})`);
    if (mintLive) critical.push("mint-authority");
    if (freezeLive) critical.push("freeze-authority");
    if (mintLive) flags.push("Mint authority is still live: new supply can be created at any time.");
    if (freezeLive) flags.push("Freeze authority is live: holders' token accounts can be frozen.");
  }
  if (x.mint?.riskyExtensions.length) { critical.push("risky-extension"); sec = (sec ?? 0) + 0.5; secEv.push(`Token-2022 extensions: ${x.mint.riskyExtensions.join(", ")}`); flags.push(`Token-2022 extensions present (${x.mint.riskyExtensions.join(", ")}): transfers can be taxed, hooked or seized.`); }
  if (x.tokenInfo?.honeypot === "yes") { critical.push("honeypot"); sec = 1; secEv.push("CoinGecko flags honeypot"); flags.push("CoinGecko flags this token as a possible honeypot."); }
  add("security", "Contract / mint security", sec, secEv.join("; ") || "mint data unavailable");

  const age = f.ageHours;
  add("age", "Pool age", age === null ? null : age < 24 ? 1 : age < 24 * 7 ? 0.5 : age < 24 * 30 ? 0.2 : 0.05, age === null ? "creation time missing" : `pool created ${age < 48 ? `${age.toFixed(1)} hours` : `${(age / 24).toFixed(0)} days`} ago`);
  if (age !== null && age < 24) flags.push(`New pool (${age.toFixed(1)}h old): no track record.`);
  add("freshness", "Data freshness", x.staleData ? 1 : 0, x.staleData ? "served from cache after a failed refresh" : "fresh API responses");
  return { score: Math.round(c.reduce((s, x) => s + x.points, 0)), components: c, method: "sum of weighted components; unknown inputs scored 0.5 (never as safe)", flags, critical };
}

/**
 * CONFIDENCE, 0-100: how much the assessment can be trusted, NOT how likely it is to go up.
 * = 70 × (share of risk inputs actually observed) + 30 × (cross-source agreement, if a cross-check ran; else 0.5).
 */
export function confidence(risk: Score, crossCheck: number | null): { score: number; evidence: string } {
  const observed = risk.components.filter((c) => !c.missing).length / risk.components.length;
  const agree = crossCheck === null ? 0.5 : clamp(crossCheck);
  return { score: Math.round(70 * observed + 30 * agree), evidence: `${Math.round(observed * 100)}% of risk inputs observed; cross-source agreement ${crossCheck === null ? "not checked (0.5)" : `${Math.round(agree * 100)}%`}` };
}

export type Verdict = "RESEARCH" | "HIGH-RISK MOMENTUM" | "WATCH" | "NOISE";
/**
 * RESEARCH needs: opportunity ≥ 65, risk < 45, a completed deep-dive (security + history read) and no critical flag.
 * Screened-only candidates (no deep-dive) can be at most WATCH, because their security is unverified.
 */
export function verdict(opp: number, risk: number, o: { deepDived: boolean; critical: string[] } = { deepDived: true, critical: [] }): Verdict {
  if (opp >= 65 && (risk >= 45 || o.critical.length)) return "HIGH-RISK MOMENTUM";
  if (opp >= 65 && o.deepDived) return "RESEARCH";
  if (opp >= 45) return "WATCH";
  return "NOISE";
}
export const VERDICT_TEXT: Record<Verdict, string> = {
  RESEARCH: "Unusual activity with acceptable measured risk: worth a closer human look.",
  "HIGH-RISK MOMENTUM": "Activity is unusual, but measured risk is high. Treat as a warning as much as an opportunity.",
  WATCH: "Some signals, not enough to stand out. Keep monitoring.",
  NOISE: "Nothing unusual enough to act on.",
};
