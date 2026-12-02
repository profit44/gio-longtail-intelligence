import type { CgConfig } from "../cg/client";
import * as D from "../data";
import type { TokenMarket } from "../cg/parse";
import { getWalletHoldings, getActivity, labelTransactions, isSolanaAddress, type RpcConfig } from "../solana/rpc";
import type { Claim, SourceRef } from "../types";
import { usd } from "../engine/stats";

/**
 * WALLET EXIT-RISK CHECK. For each SPL holding: CoinGecko price, total DEX liquidity and 24h volume →
 * position value, share of all liquidity, and an exit-risk label. Read-only: nothing is signed or moved.
 */
export interface HoldingView { mint: string; symbol: string | null; name: string | null; image: string | null; amount: number; program: string; priceUsd: number | null; valueUsd: number | null; liquidityUsd: number | null; volume24: number | null; positionOfLiquidityPct: number | null; exitRisk: "LOW" | "MEDIUM" | "HIGH" | "UNPRICED"; note: string }
export interface WalletReport { address: string; generatedAt: string; sol: number | null; solUsd: number | null; totalUsd: number | null; holdings: HoldingView[]; unpricedCount: number; activity: { sampled: number; perMinute: number | null; failedPct: number | null; newestAt: string | null; dexUsage: Record<string, number>; decoded: number } | null; claims: Claim[]; sources: SourceRef[]; warnings: string[] }

export function exitRisk(valueUsd: number | null, liq: number | null): { label: HoldingView["exitRisk"]; share: number | null; note: string } {
  if (valueUsd === null || liq === null || liq <= 0) return { label: "UNPRICED", share: null, note: "No CoinGecko price or liquidity for this mint" };
  const share = (valueUsd / liq) * 100;
  if (share >= 5 || liq < 20_000) return { label: "HIGH", share, note: `Position is ${share.toFixed(2)}% of all ${usd(liq)} DEX liquidity: selling would move the price materially` };
  if (share >= 1 || liq < 100_000) return { label: "MEDIUM", share, note: `Position is ${share.toFixed(2)}% of ${usd(liq)} liquidity: expect noticeable slippage` };
  return { label: "LOW", share, note: `Position is ${share.toFixed(3)}% of ${usd(liq)} liquidity` };
}

export async function analyzeWallet(cfg: CgConfig, rpcCfg: RpcConfig, address: string): Promise<WalletReport> {
  if (!isSolanaAddress(address)) throw Object.assign(new Error("invalid Solana address"), { status: 400 });
  const warnings: string[] = []; const sources: SourceRef[] = [];
  const h = await getWalletHoldings(rpcCfg, address);
  warnings.push(...h.errors);
  const sorted = [...h.tokens].sort((a, b) => b.amount - a.amount);
  const mints = sorted.map((t) => t.mint);
  const market = new Map<string, TokenMarket>();
  // batch CoinGecko lookups, 30 mints per call; capped at 60 mints to protect the rate limit
  for (let i = 0; i < Math.min(mints.length, 60); i += 30) {
    try { const r = await D.fetchTokensMulti(cfg, mints.slice(i, i + 30)); sources.push(r.ref); for (const m of r.value) market.set(m.address, m); }
    catch (e) { warnings.push(`tokens/multi: ${(e as Error).message}`); }
  }
  let solUsd: number | null = null;
  try { const r = await D.fetchTokensMulti(cfg, ["So11111111111111111111111111111111111111112"]); sources.push(r.ref); solUsd = r.value[0]?.priceUsd ?? null; } catch { /* optional */ }
  const holdings: HoldingView[] = sorted.map((t) => {
    const m = market.get(t.mint);
    const value = m?.priceUsd != null ? m.priceUsd * t.amount : null;
    const er = exitRisk(value, m?.liquidityUsd ?? null);
    return { mint: t.mint, symbol: m?.symbol ?? null, name: m?.name ?? null, image: m?.image ?? null, amount: t.amount, program: t.program, priceUsd: m?.priceUsd ?? null, valueUsd: value, liquidityUsd: m?.liquidityUsd ?? null, volume24: m?.volume24 ?? null, positionOfLiquidityPct: er.share, exitRisk: er.label, note: er.note };
  }).sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
  let activity: WalletReport["activity"] = null;
  try {
    const a = await getActivity(rpcCfg, address, 50);
    const dec = await labelTransactions(rpcCfg, a.signatures.filter((s) => !s.err).slice(0, 5).map((s) => s.sig));
    const dexUsage: Record<string, number> = {};
    for (const d of dec) for (const x of d.dex) dexUsage[x] = (dexUsage[x] || 0) + 1;
    activity = { sampled: a.sampled, perMinute: a.perMinute, failedPct: a.failedPct, newestAt: a.newestAt, dexUsage, decoded: dec.length };
  } catch (e) { warnings.push(`activity: ${(e as Error).message}`); }
  const priced = holdings.filter((x) => x.valueUsd !== null);
  const tokensUsd = priced.reduce((s, x) => s + (x.valueUsd || 0), 0);
  const totalUsd = (h.sol !== null && solUsd !== null ? h.sol * solUsd : 0) + tokensUsd;
  const high = priced.filter((x) => x.exitRisk === "HIGH");
  const claims: Claim[] = [
    { kind: "FACT", text: `${h.tokens.length} SPL token balances and ${h.sol?.toFixed(4) ?? "n/a"} SOL read from Solana mainnet.`, source: { endpoint: "getTokenAccountsByOwner + getBalance", via: "solana-rpc", fetchedAt: new Date().toISOString() } },
    { kind: "FACT", text: `${priced.length} holdings priced by CoinGecko; ${holdings.length - priced.length} have no CoinGecko price (dust, spam or unlisted).`, source: sources[0] },
  ];
  if (priced.length) claims.push({ kind: "ESTIMATE", text: `Priced value ≈ ${usd(totalUsd)}; largest position ${priced[0].symbol ?? priced[0].mint.slice(0, 6)} at ${usd(priced[0].valueUsd)} (${totalUsd ? ((priced[0].valueUsd! / totalUsd) * 100).toFixed(0) : "?"}% of priced value).` });
  if (high.length) claims.push({ kind: "OPINION", text: `${high.length} position(s) look hard to exit at the quoted price: ${high.slice(0, 4).map((x) => x.symbol ?? x.mint.slice(0, 6)).join(", ")}.` });
  return { address, generatedAt: new Date().toISOString(), sol: h.sol, solUsd, totalUsd: priced.length || h.sol ? totalUsd : null, holdings: holdings.slice(0, 50), unpricedCount: holdings.length - priced.length, activity, claims, sources, warnings };
}
