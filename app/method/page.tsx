import { OPP_WEIGHTS, RISK_WEIGHTS, RULES_VERSION, CONCENTRATION_CRITICAL_PCT } from "@/lib/engine/scoring";
import { RULES } from "@/lib/engine/tracker";
import { ENDPOINTS } from "@/lib/cg/endpoints";
import { Attribution } from "@/components/Nav";

export const metadata = { title: "Method: GIO Longtail Intelligence" };
const OPP_TXT: Record<string, string> = {
  volumeAccel: "max(last-1h, last-6h hourly volume) ÷ 24h hourly average. 1× = 0, ≥3× = full points.",
  breadth: "log10(buyers + sellers in 24h) ÷ 4, minus a penalty when trades per wallet exceed 8 (repetitive / bot flow).",
  depth: "log10(pool liquidity USD): $10K = 0, $1M = full points.",
  momentum: "+0.4 if 6h > 0, +0.3 if 24h > 0, +0.3 if 1h > −5%; −0.5 if overextended (>300%/24h or >80%/1h); −0.4 if under 35% of last-hour trades are buys.",
  attentionGap: "1 if the token is NOT in CoinGecko's trending searches and FDV < $100M; 0 if it is already trending.",
  completeness: "share of the 10 required pool fields that were present.",
};
const RISK_TXT: Record<string, string> = {
  liquidity: "<$10K = 1 · <$50K = 0.75 · <$250K = 0.45 · <$1M = 0.2 · else 0.05.",
  volumeReliability: "max of: 24h turnover (volume ÷ liquidity >30× = 0.8), trades per wallet (>20 = 0.9), and the share of the last 300 trades made by the single most active wallet (>30% = 0.9).",
  volatility: "hourly log-return σ ÷ 15% from 48-72 hourly candles (fallback: |24h change| ÷ 200).",
  concentration: "top-10 holder share from CoinGecko token info (fallback: Solana getTokenLargestAccounts): >60% = 1 · >40% = 0.7 · >25% = 0.4 · else 0.15.",
  security: "mint authority live +0.5, freeze authority live +0.4 (read on-chain), risky Token-2022 extension +0.5, CoinGecko honeypot flag = 1.",
  age: "pool <24h = 1 · <7d = 0.5 · <30d = 0.2 · else 0.05.",
  freshness: "1 if any input was served from stale cache after a failed refresh.",
};
export default function Method() {
  return (
    <>
      <section className="hero"><div className="row" style={{ justifyContent: "space-between" }}><h1>Methodology</h1><Attribution /></div><p>The agent is deterministic: the same API responses always produce the same scores, verdicts and text. No language model makes a decision. Every weight below is the one in the code (<span className="mono">lib/engine/scoring.ts</span>).</p></section>
      <div className="grid g2">
        <section className="panel"><h2>Opportunity score (0-100)</h2><p className="dim" style={{ marginTop: 0 }}>&quot;Is something unusual happening that the market may not have noticed?&quot; Missing inputs score 0.</p><table className="tbl"><tbody>{Object.entries(OPP_WEIGHTS).map(([k, w]) => <tr key={k}><td><b>{k}</b></td><td>{w}</td><td style={{ whiteSpace: "normal" }}>{OPP_TXT[k]}</td></tr>)}</tbody></table></section>
        <section className="panel"><h2>Risk score (0-100, higher = riskier)</h2><p className="dim" style={{ marginTop: 0 }}>Unknown inputs score 0.5. Missing data is never treated as safe.</p><table className="tbl"><tbody>{Object.entries(RISK_WEIGHTS).map(([k, w]) => <tr key={k}><td><b>{k}</b></td><td>{w}</td><td style={{ whiteSpace: "normal" }}>{RISK_TXT[k]}</td></tr>)}</tbody></table></section>
      </div>
      <div className="grid g3" style={{ marginTop: 14 }}>
        <section className="panel"><h2>Confidence (0-100)</h2><p style={{ marginTop: 0 }}>How far the assessment can be trusted, <b>not</b> how likely the price is to rise: 70 × share of risk inputs actually observed + 30 × cross-source agreement. Agreement compares CoinGecko&apos;s last-hour trade rate with the signature rate on the pool account on Solana (min/max ratio). If there is no cross-check, 0.5 is used.</p></section>
        <section className="panel"><h2>Verdicts</h2><ul style={{ marginTop: 0, paddingLeft: 18 }}><li><b>RESEARCH</b>: opportunity ≥ 65, risk &lt; 45, deep-dive completed, and no critical flag (live mint or freeze authority, risky Token-2022 extension, honeypot flag, liquidity &lt; $20K, or top-10 holders owning more than {CONCENTRATION_CRITICAL_PCT}% of supply).</li><li><b>HIGH-RISK MOMENTUM</b>: opportunity ≥ 65, but risk ≥ 45 or a critical flag.</li><li><b>WATCH</b>: opportunity 45-64, or a screened-only candidate (security not verified).</li><li><b>NOISE</b>: everything else.</li><li className="dim">Rules version {RULES_VERSION}. v2 (3 Dec 2026) made top-10 holder share &gt; {CONCENTRATION_CRITICAL_PCT}% a critical flag. Every ledger record from seq 4 on is stamped with the rules version it was scored with. Earlier records (v1) are left exactly as recorded.</li></ul></section>
        <section className="panel"><h2>Track-record grading</h2><ul style={{ marginTop: 0, paddingLeft: 18 }}><li>USEFUL: flagged, then ≥ +{RULES.usefulPct}%</li><li>FALSE POSITIVE: flagged, then ≤ {RULES.falsePositivePct}%</li><li>MISSED: not flagged, then ≥ +{RULES.missedPct}%</li><li>UNRESOLVED: no current price (dead pool). Also shown in a worst-case FP rate.</li><li>ILLIQUID: current liquidity under ${RULES.minExitLiquidityUsd.toLocaleString("en-US")} (e.g. liquidity pulled). The quoted price can't be realised, so a flagged call counts as FALSE POSITIVE and its return is left out of averages.</li><li>The ledger is append-only and hash-chained. SQLite triggers block UPDATE and DELETE.</li></ul></section>
      </div>
      <section className="panel" style={{ marginTop: 14 }}><h2>Claim labels</h2><p style={{ margin: 0 }}><span className="k k-FACT">FACT</span> a value copied from an API response, with its endpoint and fetch time. <span className="k k-ESTIMATE">ESTIMATE</span> a number GIO derived from facts (ratios, scores, cross-checks). <span className="k k-OPINION">OPINION</span> GIO&apos;s rule-based interpretation. It is never advice.</p></section>
      <section className="panel scroll" style={{ marginTop: 14 }}><h2>Data sources</h2><table className="tbl"><thead><tr><th>CoinGecko endpoint</th><th>Min plan</th><th>Purpose</th></tr></thead><tbody>{Object.values(ENDPOINTS).map((e) => <tr key={e.id}><td className="mono">{e.path}</td><td>{e.minPlan}</td><td style={{ whiteSpace: "normal" }}>{e.purpose}</td></tr>)}</tbody></table><p className="dim">Solana RPC (mainnet-beta, read-only): getAccountInfo (jsonParsed mint), getTokenLargestAccounts, getSignaturesForAddress, getTransaction, getTokenAccountsByOwner, getBalance, getSlot. Devnet: Memo-program transactions that the user signs, read back with getTransaction.</p></section>
      <section className="panel" style={{ marginTop: 14 }}><h2>What GIO cannot know</h2><p style={{ margin: 0 }}>Team identity, token unlocks and vesting, off-chain news, CEX order books, insider wallets and intent. A low risk score means only that the measured risks are low. It does not mean a token is safe, and GIO does not claim to detect rug pulls.</p></section>
    </>
  );
}
