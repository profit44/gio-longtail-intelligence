import type { Pool } from "../cg/parse";

/** Derived, deterministic features of one pool. null = the inputs were missing (never silently 0). */
export interface PoolFeatures {
  ageHours: number | null;
  turnover24: number | null; // vol24 / liquidity
  volAccel1h: number | null; // last-hour volume vs 24h hourly average
  volAccel6h: number | null; // last-6h hourly rate vs 24h hourly average
  buyShare1h: number | null; // buys / (buys + sells) in the last hour
  buyerSellerRatio24: number | null;
  tradesPerTrader24: number | null; // (buys+sells)/(buyers+sellers): high = repetitive / bot flow
  avgTradeUsd24: number | null;
  traders24: number | null;
  fdvToLiquidity: number | null;
  completeness: number; // 0..1 share of key inputs present
}

const div = (a: number | null, b: number | null) => (a === null || b === null || b === 0 ? null : a / b);

export function poolFeatures(p: Pool, now = Date.now()): PoolFeatures {
  const t24 = p.tx.h24, t1 = p.tx.h1;
  const trades24 = t24.buys !== null && t24.sells !== null ? t24.buys + t24.sells : null;
  const traders24 = t24.buyers !== null && t24.sellers !== null ? t24.buyers + t24.sellers : null;
  const hourly24 = p.volume.h24 !== null ? p.volume.h24 / 24 : null;
  const inputs = [p.liquidityUsd, p.volume.h24, p.volume.h1, p.volume.h6, p.change.h1, p.change.h24, t24.buys, t24.buyers, p.fdvUsd, p.createdAt];
  const created = p.createdAt ? Date.parse(p.createdAt) : NaN;
  return {
    ageHours: Number.isFinite(created) ? Math.max(0, (now - created) / 3600_000) : null,
    turnover24: div(p.volume.h24, p.liquidityUsd),
    volAccel1h: div(p.volume.h1, hourly24),
    volAccel6h: div(p.volume.h6 !== null ? p.volume.h6 / 6 : null, hourly24),
    buyShare1h: t1.buys !== null && t1.sells !== null && t1.buys + t1.sells > 0 ? t1.buys / (t1.buys + t1.sells) : null,
    buyerSellerRatio24: div(t24.buyers, t24.sellers),
    tradesPerTrader24: div(trades24, traders24),
    avgTradeUsd24: div(p.volume.h24, trades24),
    traders24,
    fdvToLiquidity: div(p.fdvUsd, p.liquidityUsd),
    completeness: inputs.filter((x) => x !== null && x !== undefined).length / inputs.length,
  };
}
