import type { LedgerRecord, LedgerCandidate } from "../store/ledger";

/**
 * TRACK RECORD. Re-prices every past discovery with today's CoinGecko price and grades it, without editing the past.
 *  - flagged = verdict RESEARCH or HIGH-RISK MOMENTUM at discovery time
 *  - USEFUL: flagged and price ≥ +10% since discovery
 *  - FALSE POSITIVE: flagged and price ≤ −15%
 *  - NEUTRAL: flagged, in between
 *  - MISSED: NOT flagged, but price ≥ +25% (an opportunity the radar ranked too low)
 *  - UNRESOLVED: no current price (pool dead or delisted). Reported separately and also in a worst-case FP rate.
 * - ILLIQUID: current pool liquidity < $1K (e.g. liquidity pulled). The quoted price cannot be realised, so a flagged
 *   call counts as FALSE POSITIVE, an unflagged one as IGNORED (correctly avoided), and its return is left out of averages.
 * Only discoveries older than the horizon are graded.
 */
export const RULES = { usefulPct: 10, falsePositivePct: -15, missedPct: 25, minExitLiquidityUsd: 1000 } as const;
export type Outcome = "USEFUL" | "FALSE POSITIVE" | "NEUTRAL" | "MISSED" | "IGNORED" | "UNRESOLVED" | "PENDING" | "NOT CHECKED";

export interface Graded extends LedgerCandidate { scanId: string; at: string; ageHours: number; nowPrice: number | null; returnPct: number | null; outcome: Outcome; flagged: boolean; illiquid?: boolean; nowLiquidityUsd?: number | null }
export interface TrackSummary {
  horizonHours: number; scans: number; graded: number; pending: number; notChecked: number; illiquid: number;
  flagged: { n: number; useful: number; falsePositive: number; neutral: number; unresolved: number; avgReturnPct: number | null; medianReturnPct: number | null };
  unflagged: { n: number; missed: number; unresolved: number; avgReturnPct: number | null; medianReturnPct: number | null };
  hitRatePct: number | null; falsePositiveRatePct: number | null; worstCaseFalsePositiveRatePct: number | null; edgePct: number | null;
  rules: typeof RULES; note: string;
}

export const isFlagged = (v: string) => v === "RESEARCH" || v === "HIGH-RISK MOMENTUM";

/** Which tokens need a fresh price, capped (budget). Flagged first, then the top-ranked unflagged ones. */
export function tokensToPrice(records: LedgerRecord[], max = 60): string[] {
  const flagged: string[] = [], rest: string[] = [];
  for (const r of [...records].reverse()) for (const c of r.candidates) (isFlagged(c.verdict) ? flagged : rest).push(c.token);
  return [...new Set([...flagged, ...rest])].slice(0, max);
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r1 = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);

export function grade(records: LedgerRecord[], prices: Record<string, number>, now = Date.now(), horizonHours = 6, requested?: Set<string>, liquidity: Record<string, number | null> = {}): { items: Graded[]; summary: TrackSummary } {
  const items: Graded[] = [];
  for (const r of records) {
    const ageHours = (now - Date.parse(r.at)) / 3600_000;
    for (const c of r.candidates) {
      const flagged = isFlagged(c.verdict);
      const nowPrice = prices[c.token] ?? null;
      const returnPct = nowPrice !== null && c.priceUsd ? ((nowPrice - c.priceUsd) / c.priceUsd) * 100 : null;
      const nowLiq = c.token in liquidity ? liquidity[c.token] : undefined;
      const illiquid = nowLiq !== undefined && nowLiq !== null && nowLiq < RULES.minExitLiquidityUsd;
      let outcome: Outcome;
      if (ageHours < horizonHours) outcome = "PENDING";
      else if (requested && !requested.has(c.token)) outcome = "NOT CHECKED"; // outside this run's price budget
      else if (!(c.token in prices)) outcome = "UNRESOLVED";
      else if (returnPct === null) outcome = "UNRESOLVED";
      else if (illiquid) outcome = flagged ? "FALSE POSITIVE" : "IGNORED";
      else if (flagged) outcome = returnPct >= RULES.usefulPct ? "USEFUL" : returnPct <= RULES.falsePositivePct ? "FALSE POSITIVE" : "NEUTRAL";
      else outcome = returnPct >= RULES.missedPct ? "MISSED" : "IGNORED";
      items.push({ ...c, scanId: r.scanId, at: r.at, ageHours: Math.round(ageHours * 10) / 10, nowPrice, returnPct: r1(returnPct), outcome, flagged, ...(nowLiq !== undefined ? { nowLiquidityUsd: nowLiq } : {}), ...(illiquid ? { illiquid: true } : {}) });
    }
  }
  const done = items.filter((i) => i.outcome !== "PENDING" && i.outcome !== "NOT CHECKED");
  const fl = done.filter((i) => i.flagged), un = done.filter((i) => !i.flagged);
  const flR = fl.filter((i) => i.returnPct !== null && !i.illiquid).map((i) => i.returnPct!), unR = un.filter((i) => i.returnPct !== null && !i.illiquid).map((i) => i.returnPct!);
  const useful = fl.filter((i) => i.outcome === "USEFUL").length, fp = fl.filter((i) => i.outcome === "FALSE POSITIVE").length, unresolvedF = fl.filter((i) => i.outcome === "UNRESOLVED").length;
  const resolvedF = fl.length - unresolvedF;
  const a = avg(flR), b = avg(unR);
  return {
    items,
    summary: {
      horizonHours, scans: records.length, graded: done.length, pending: items.filter((i) => i.outcome === "PENDING").length, notChecked: items.filter((i) => i.outcome === "NOT CHECKED").length, illiquid: done.filter((i) => i.illiquid).length,
      flagged: { n: fl.length, useful, falsePositive: fp, neutral: fl.filter((i) => i.outcome === "NEUTRAL").length, unresolved: unresolvedF, avgReturnPct: r1(a), medianReturnPct: r1(median(flR)) },
      unflagged: { n: un.length, missed: un.filter((i) => i.outcome === "MISSED").length, unresolved: un.filter((i) => i.outcome === "UNRESOLVED").length, avgReturnPct: r1(b), medianReturnPct: r1(median(unR)) },
      hitRatePct: resolvedF ? r1((useful / resolvedF) * 100) : null,
      falsePositiveRatePct: resolvedF ? r1((fp / resolvedF) * 100) : null,
      worstCaseFalsePositiveRatePct: fl.length ? r1(((fp + unresolvedF) / fl.length) * 100) : null,
      edgePct: a !== null && b !== null ? r1(a - b) : null,
      rules: RULES,
      note: done.length ? "Graded against current CoinGecko on-chain prices. Past records are never edited; every number here can be recomputed from data/ledger.jsonl." : `No discovery is older than ${horizonHours}h yet, so nothing can be graded. Results appear as the scheduled agent keeps scanning.`,
    },
  };
}
