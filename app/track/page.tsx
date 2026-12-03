"use client";
import { useEffect, useState } from "react";
import { Disclaimer, pct, cls, usd, wib, short, TokenLink } from "@/components/ui";
import { Attribution } from "@/components/Nav";

export default function Track() {
  const [h, setH] = useState(6);
  const [d, setD] = useState<any>(null);
  const [ledger, setLedger] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setD(null); fetch(`/api/track?horizon=${h}`).then((r) => r.json()).then((j) => (j.error ? setErr(j.error) : setD(j))).catch((e) => setErr(e.message)); }, [h]);
  useEffect(() => { fetch("/api/ledger").then((r) => r.json()).then(setLedger).catch(() => {}); }, []);
  const s = d?.summary;
  return (
    <>
      <section className="hero"><div className="row" style={{ justifyContent: "space-between" }}><h1>Track record: was the radar right?</h1><Attribution /></div><p>Every scan the scheduled agent runs is written to an append-only, hash-chained ledger in the public repo. Here each past discovery is re-priced with today&apos;s CoinGecko data and graded, including false positives and the opportunities it missed. Nothing is edited after the fact.</p></section>
      <div className="row" style={{ marginBottom: 12 }}>{[1, 6, 24, 72].map((x) => <button key={x} className={`btn small ${h === x ? "" : "ghost"}`} onClick={() => setH(x)}>grade after {x}h</button>)}</div>
      {err ? <div className="banner err">{err}</div> : null}
      {!d ? <div className="skel" /> : <>
        <div className={`banner ${d.chain.ok ? "ok" : "err"}`} data-testid="chain-status">Ledger: {d.chain.count} scans from {d.ledgerSource}; hash chain {d.chain.ok ? "VERIFIED (no record modified)" : `BROKEN at record ${d.chain.brokenAt}: ${d.chain.reason}`}. First scan {wib(d.firstScanAt)}, latest {wib(d.lastScanAt)}.</div>
        <div className="grid g4" data-testid="track-summary">
          <div className="panel kpi"><div className="v">{s.hitRatePct === null ? "n/a" : `${s.hitRatePct}%`}</div><div className="l">hit rate: flagged and ≥ +{s.rules.usefulPct}% ({s.flagged.useful}/{s.flagged.n - s.flagged.unresolved})</div></div>
          <div className="panel kpi"><div className="v down">{s.falsePositiveRatePct === null ? "n/a" : `${s.falsePositiveRatePct}%`}</div><div className="l">false positives: flagged and ≤ {s.rules.falsePositivePct}% (worst case incl. dead pools: {s.worstCaseFalsePositiveRatePct ?? "n/a"}%)</div></div>
          <div className="panel kpi"><div className="v">{s.unflagged.missed}</div><div className="l">missed: not flagged but ≥ +{s.rules.missedPct}%</div></div>{s.illiquid ? <div className="panel kpi"><div className="v">{s.illiquid}</div><div className="l">illiquid now (&lt; ${s.rules.minExitLiquidityUsd}): price not realisable</div></div> : null}
          <div className="panel kpi"><div className={`v ${cls(s.edgePct)}`}>{s.edgePct === null ? "n/a" : pct(s.edgePct)}</div><div className="l">edge: avg flagged return − avg unflagged ({pct(s.flagged.avgReturnPct)} vs {pct(s.unflagged.avgReturnPct)})</div></div>
        </div>
        <p className="dim">{s.note} Graded: {s.graded}; pending (younger than {s.horizonHours}h): {s.pending}; outside this run&apos;s price budget: {s.notChecked}.</p>
        <section className="panel scroll"><h2>Graded discoveries (newest first)</h2><table className="tbl" data-testid="track-table"><thead><tr><th>Discovered</th><th>Token</th><th>Verdict then</th><th>Opp / Risk</th><th>Price then</th><th>Price now</th><th>Return</th><th>Outcome</th></tr></thead><tbody>
          {d.items.slice(0, 120).map((i: any) => <tr key={i.scanId + i.pool}><td>{wib(i.at)}</td><td><TokenLink pool={i.pool}>{i.symbol ?? short(i.token)}</TokenLink></td><td>{i.verdict}</td><td>{i.opp} / {i.risk}</td><td>{usd(i.priceUsd)}</td><td>{usd(i.nowPrice)}</td><td className={cls(i.returnPct)}>{pct(i.returnPct)}</td><td><span className="tag">{i.outcome}</span>{i.illiquid ? <span className="dim" title="current liquidity below the exit threshold"> illiquid ({usd(i.nowLiquidityUsd)} liq.)</span> : null}</td></tr>)}
        </tbody></table></section>
      </>}
      {ledger ? <section className="panel" style={{ marginTop: 14 }}><h2>Latest ledger records</h2><ul className="claims">{ledger.public.latest.map((r: any) => <li key={r.hash}><span className="tag">#{r.seq}</span><span className="mono" style={{ fontSize: 12 }}>{wib(r.at)} · {r.agent} · {r.mode} · {r.candidates} candidates · hash {r.hash.slice(0, 16)}… ← prev {r.prevHash.slice(0, 10)}…</span></li>)}</ul><p className="dim">This instance&apos;s own session store ({ledger.session.store}): {ledger.session.count} scans, chain {ledger.session.chain.ok ? "verified" : "broken"}.</p></section> : null}
      <Disclaimer />
    </>
  );
}
