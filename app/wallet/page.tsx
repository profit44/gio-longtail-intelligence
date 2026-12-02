"use client";
import { useEffect, useState } from "react";
import type { WalletReport } from "@/lib/agent/wallet";
import { useConnection } from "@/components/wallet";
import WalletBar from "@/components/WalletBar";
import { Claims, Disclaimer, usd, short, ago } from "@/components/ui";
import { Attribution } from "@/components/Nav";

const RISK_CLS: Record<string, string> = { LOW: "up", MEDIUM: "", HIGH: "down", UNPRICED: "dim" };
export default function WalletPage() {
  const c = useConnection();
  const [addr, setAddr] = useState("");
  const [r, setR] = useState<WalletReport | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(a: string) {
    setBusy(true); setErr(null); setR(null);
    try { const x = await fetch(`/api/wallet?address=${encodeURIComponent(a.trim())}`); const j = await x.json(); if (!x.ok) throw new Error(j.error || `HTTP ${x.status}`); setR(j.report); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  useEffect(() => { if (c.account) { setAddr(c.account.address); run(c.account.address); } }, [c.account]);
  return (
    <>
      <section className="hero"><div className="row" style={{ justifyContent: "space-between" }}><h1>Wallet exit-risk check</h1><Attribution /></div><p>Connect a Solana wallet (read-only: GIO only asks for your public address) or paste any address. GIO reads every SPL balance on Solana mainnet, prices it with CoinGecko on-chain data and compares each position with the token&apos;s total DEX liquidity: <b>could you actually sell it at the quoted price?</b></p></section>
      <div className="panel"><WalletBar c={c} />
        <form className="row" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); run(addr); }}>
          <input className="in" style={{ flex: 1 }} placeholder="Solana wallet address" value={addr} onChange={(e) => setAddr(e.target.value)} data-testid="wallet-input" aria-label="Solana wallet address" />
          <button className="btn" disabled={busy || !addr.trim()} data-testid="wallet-analyze">{busy ? "Analyzing…" : "Analyze"}</button>
        </form>
      </div>
      {err ? <div className="banner err" data-testid="error">{err}</div> : null}
      {busy ? <div className="skel" style={{ marginTop: 14 }} /> : null}
      {r ? <>
        <div className="grid g4" style={{ marginTop: 14 }} data-testid="wallet-report">
          <div className="panel kpi"><div className="v">{usd(r.totalUsd)}</div><div className="l">priced value (SOL + tokens)</div></div>
          <div className="panel kpi"><div className="v">{r.sol?.toFixed(3) ?? "n/a"}</div><div className="l">SOL ({usd(r.solUsd)} each)</div></div>
          <div className="panel kpi"><div className="v">{r.holdings.length}</div><div className="l">SPL tokens ({r.unpricedCount} without a CoinGecko price)</div></div>
          <div className="panel kpi"><div className="v down">{r.holdings.filter((h) => h.exitRisk === "HIGH").length}</div><div className="l">HIGH exit-risk positions</div></div>
        </div>
        <div className="grid g2" style={{ marginTop: 14 }}>
          <section className="panel"><h2>Assessment</h2><Claims items={r.claims} /></section>
          <section className="panel"><h2>On-chain activity <span className="tag">RPC</span></h2>{r.activity ? <><p style={{ marginTop: 0 }}>{r.activity.sampled} recent signatures; newest {ago(r.activity.newestAt)}; {r.activity.failedPct?.toFixed(0)}% failed.</p><p className="dim">DEX programs in the last {r.activity.decoded} decoded transactions: {Object.entries(r.activity.dexUsage).map(([k, v]) => `${k} ×${v}`).join(", ") || "none of the labelled DEXes"}</p></> : <div className="dim">unavailable</div>}</section>
        </div>
        <section className="panel scroll" style={{ marginTop: 14 }}><h2>Holdings</h2><table className="tbl" data-testid="holdings"><thead><tr><th>Token</th><th>Amount</th><th>Price</th><th>Value</th><th>Total DEX liquidity</th><th>Position / liquidity</th><th>Exit risk</th></tr></thead><tbody>
          {r.holdings.map((h) => <tr key={h.mint}><td><b>{h.symbol ?? short(h.mint)}</b> <span className="dim">{h.program === "spl-token-2022" ? "T22" : ""}</span></td><td>{h.amount.toLocaleString("en-US", { maximumFractionDigits: 4 })}</td><td>{usd(h.priceUsd)}</td><td>{usd(h.valueUsd)}</td><td>{usd(h.liquidityUsd)}</td><td>{h.positionOfLiquidityPct === null ? "n/a" : `${h.positionOfLiquidityPct.toFixed(3)}%`}</td><td className={RISK_CLS[h.exitRisk]} title={h.note}>{h.exitRisk}</td></tr>)}
        </tbody></table></section>
        {r.warnings.length ? <details className="banner"><summary>{r.warnings.length} warning(s)</summary><ul>{r.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></details> : null}
      </> : null}
      <Disclaimer />
    </>
  );
}
