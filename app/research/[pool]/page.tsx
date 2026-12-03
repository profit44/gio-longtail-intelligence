"use client";
import { use, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import type { ResearchReport } from "@/lib/agent/research";
import { Claims, Components, ScoreBox, Steps, Verdict, Src, Disclaimer, usd, pct, cls, short, ago, wib } from "@/components/ui";
import { Attribution } from "@/components/Nav";
import WalletBar from "@/components/WalletBar";
import { useConnection, anchorReportOnDevnet } from "@/components/wallet";
const PriceChart = dynamic(() => import("@/components/PriceChart"), { ssr: false });

export default function Research({ params }: { params: Promise<{ pool: string }> }) {
  const { pool } = use(params);
  const [r, setR] = useState<ResearchReport | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tf, setTf] = useState<"hour" | "day">("hour");
  useEffect(() => {
    let off = false;
    fetch(`/api/research?pool=${encodeURIComponent(pool)}`).then(async (x) => { const j = await x.json(); if (!x.ok) throw new Error(j.error || `HTTP ${x.status}`); if (!off) setR(j.report); }).catch((e) => !off && setErr(e.message));
    return () => { off = true; };
  }, [pool]);
  if (err) return <div className="banner err" style={{ marginTop: 20 }} data-testid="error">Research failed: {err}</div>;
  if (!r) return <><section className="hero"><h1>Researching {short(pool, 6)}…</h1><p>The agent is collecting CoinGecko market data, price history, trades and pools, then reading the token mint and pool activity on Solana. Usually 10-40 seconds on the free tier.</p></section><div className="grid g2"><div className="skel" /><div className="skel" /></div></>;
  const s = r.subject;
  return (
    <>
      <section className="hero">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="row">{s.image ? <img src={s.image} alt="" width={40} height={40} style={{ borderRadius: "50%" }} /> : null}<h1 data-testid="report-title">{s.symbol} research report</h1><Verdict v={r.verdict} /></div>
          <Attribution />
        </div>
        <p>{s.name} · pool <span className="mono">{short(s.pool, 6)}</span> on {s.dex} · mint <span className="mono">{short(s.token, 6)}</span> · generated {wib(r.generatedAt)} in {(r.durationMs / 1000).toFixed(1)}s · API mode {r.mode}</p>
      </section>
      <div className="grid g3">
        <section className="panel"><h2>Verdict</h2><div className="scores"><ScoreBox label="Opportunity" n={r.opportunity.score} /><ScoreBox label="Risk" n={r.risk.score} kind="r" /><ScoreBox label="Confidence" n={r.confidence.score} kind="c" /></div><p style={{ marginBottom: 4 }}>{r.verdictText}</p><p className="dim" style={{ margin: 0, fontSize: 12 }}>Confidence: {r.confidence.evidence}</p></section>
        <section className="panel"><h2>What was discovered</h2><p style={{ marginTop: 0 }}>{r.card.what}</p><div className="sec">Why it is interesting</div><Claims items={r.card.why} /></section>
        <section className="panel"><h2>What changed</h2><Claims items={r.card.whatChanged} /></section>
      </div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <section className="panel"><h2>Price history <span className="row"><button className={`btn small ${tf === "hour" ? "" : "ghost"}`} onClick={() => setTf("hour")}>72h hourly</button><button className={`btn small ${tf === "day" ? "" : "ghost"}`} onClick={() => setTf("day")}>30d daily</button></span></h2><PriceChart candles={tf === "hour" ? r.candles : r.daily} label="pool OHLCV" /><div className="dim" style={{ fontSize: 11 }}>Pool OHLCV from CoinGecko on-chain data (close price, USD volume bars).</div></section>
        <section className="panel"><h2>Report claims</h2><Claims items={r.claims} /></section>
      </div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <section className="panel"><h2>Opportunity score: {r.opportunity.score}/100</h2><Components s={r.opportunity} /></section>
        <section className="panel"><h2>Risk score: {r.risk.score}/100</h2><Components s={r.risk} risk /></section>
      </div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <section className="panel"><h2>Evidence</h2><Claims items={r.card.evidence} /><div className="sec" style={{ marginTop: 12 }}>Risks</div>{r.card.risks.length ? <Claims items={r.card.risks} /> : <div className="dim">No risk flag fired.</div>}</section>
        <section className="panel"><h2>What is missing · what to monitor</h2><ul style={{ marginTop: 0, paddingLeft: 18, color: "var(--mute)" }}>{r.card.missing.map((m, i) => <li key={i}>{m}</li>)}</ul><div className="sec">Monitor next</div><ul style={{ paddingLeft: 18 }}>{r.card.monitorNext.map((m, i) => <li key={i}>{m}</li>)}</ul></section>
      </div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <section className="panel"><h2>Same token across markets <span className="tag">tokens/:address/pools</span></h2>
          {r.markets.length ? <div className="scroll"><table className="tbl" data-testid="markets"><thead><tr><th>Pool</th><th>DEX</th><th>Liquidity</th><th>Vol 24h</th><th>Price</th><th>vs liq-weighted</th></tr></thead><tbody>{r.markets.map((m) => <tr key={m.pool}><td>{m.name}</td><td>{m.dex}</td><td>{usd(m.liquidityUsd)}</td><td>{usd(m.volume24)}</td><td>{usd(m.priceUsd)}</td><td className={cls(m.deviationPct)}>{pct(m.deviationPct, 2)}</td></tr>)}</tbody></table></div> : <div className="dim">Pool list unavailable for this token right now.</div>}
        </section>
        <section className="panel" data-testid="onchain"><h2>Solana on-chain cross-check <span className="tag">RPC</span></h2>
          {r.onchain.mint ? <ul className="claims">
            <li><span className="k k-FACT">FACT</span><span>Program {r.onchain.mint.program}; supply {r.onchain.mint.supply?.toLocaleString("en-US", { maximumFractionDigits: 0 }) ?? "n/a"}; decimals {r.onchain.mint.decimals}; slot {r.onchain.mint.slot}</span></li>
            <li><span className="k k-FACT">FACT</span><span>Mint authority: <b className={r.onchain.mint.mintAuthority ? "down" : "up"}>{r.onchain.mint.mintAuthority ? `LIVE (${short(r.onchain.mint.mintAuthority)})` : "revoked"}</b> · Freeze authority: <b className={r.onchain.mint.freezeAuthority ? "down" : "up"}>{r.onchain.mint.freezeAuthority ? `LIVE (${short(r.onchain.mint.freezeAuthority)})` : "revoked"}</b></span></li>
            {r.onchain.mint.extensions.length ? <li><span className="k k-FACT">FACT</span><span>Token-2022 extensions: {r.onchain.mint.extensions.join(", ")}</span></li> : null}
          </ul> : <div className="dim">Mint account could not be read.</div>}
          <div className="sec" style={{ marginTop: 10 }}>Pool account activity</div>
          {r.onchain.poolActivity ? <p style={{ margin: "4px 0" }}>{r.onchain.poolActivity.sampled} recent signatures over {r.onchain.poolActivity.spanMinutes?.toFixed(1)} min ({r.onchain.poolActivity.perMinute?.toFixed(1)}/min), {r.onchain.poolActivity.failedPct?.toFixed(0)}% failed; newest {ago(r.onchain.poolActivity.newestAt)}.</p> : <div className="dim">unavailable</div>}
          {r.onchain.sampleTx.length ? <ul style={{ paddingLeft: 18, margin: "4px 0" }}>{r.onchain.sampleTx.map((t) => <li key={t.sig}><a href={`https://solscan.io/tx/${t.sig}`} target="_blank" rel="noopener noreferrer" className="mono">{short(t.sig, 6)}</a> {t.dex.join(" + ") || "no labelled DEX"} {t.ok ? "" : "(failed)"}</li>)}</ul> : null}
          <div className="sec" style={{ marginTop: 10 }}>Top holders (CoinGecko, paid plan)</div>
          <p className="dim" style={{ margin: "4px 0" }} data-testid="top-holders">{r.onchain.topHolders?.top10Pct != null ? `Top-10 holders own ${r.onchain.topHolders.top10Pct.toFixed(1)}%; largest ${r.onchain.topHolders.top1Pct?.toFixed(1) ?? "n/a"}%.` : r.onchain.topHolders?.error ? `Not available: ${r.onchain.topHolders.error}` : "Needs a CoinGecko Analyst/Pro key (not called in keyless or demo mode)."}</p>
          <div className="sec" style={{ marginTop: 10 }}>Largest token accounts</div>
          <p className="dim" style={{ margin: "4px 0" }}>{r.onchain.largest?.top10Pct != null ? `Top-10 accounts hold ${r.onchain.largest.top10Pct.toFixed(1)}% (includes pool vaults).` : `Not available: ${r.onchain.largest?.error || "unknown"}. Set SOLANA_RPC_URL to a dedicated RPC to enable it.`}</p>
        </section>
      </div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <section className="panel"><h2>Agent pipeline</h2><Steps steps={r.steps} /></section>
        <section className="panel"><h2>Sources ({r.sources.length})</h2><ul className="claims">{r.sources.map((x, i) => <li key={i}><span className="tag">{x.via}</span><span className="mono" style={{ fontSize: 12 }}>{x.endpoint} · {wib(x.fetchedAt)}{x.stale ? " · stale cache" : ""}</span></li>)}</ul>{r.warnings.length ? <details style={{ marginTop: 8 }}><summary>{r.warnings.length} warning(s)</summary><ul>{r.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></details> : null}</section>
      </div>
      <Anchor hash={r.hash} />
      <Disclaimer />
    </>
  );
}

function Anchor({ hash }: { hash: string }) {
  const c = useConnection();
  const [sig, setSig] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "signing" | "verifying" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");
  async function go() {
    if (!c.wallet || !c.account) return;
    setState("signing"); setMsg("");
    try {
      const s = await anchorReportOnDevnet(c.wallet, c.account, hash);
      setSig(s); setState("verifying");
      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, 2500));
        const v = await fetch(`/api/anchor?sig=${s}&hash=${hash}`).then((x) => x.json()).catch(() => null);
        if (v?.verified) { setState("done"); setMsg(`Verified on devnet at ${v.blockTime ?? "?"} (slot ${v.slot}).`); return; }
      }
      setState("done"); setMsg("Submitted. Devnet has not confirmed it yet: check the explorer link.");
    } catch (e) { setState("error"); setMsg((e as Error).message); }
  }
  return (
    <section className="panel" style={{ marginTop: 14 }} data-testid="anchor">
      <h2>Timestamp this report on Solana (devnet) <span className="tag">optional · your approval</span></h2>
      <p style={{ marginTop: 0 }}>Report fingerprint (SHA-256 of the scores, flags and source timestamps): <span className="mono" data-testid="report-hash" style={{ wordBreak: "break-all" }}>{hash}</span></p>
      <p className="dim" style={{ marginTop: 0 }}>Signing writes one Memo instruction, <span className="mono">GIO-LONGTAIL v1 report &lt;hash&gt;</span>, to <b>devnet</b>. It transfers no funds and uses only worthless devnet SOL for the fee (get some at faucet.solana.com). It proves later that this exact report existed at this time. Nothing is ever signed on mainnet.</p>
      <WalletBar c={c} />
      {c.account ? <div className="row" style={{ marginTop: 10 }}><button className="btn" onClick={go} disabled={state === "signing" || state === "verifying"} data-testid="anchor-btn">{state === "signing" ? "Approve in your wallet…" : state === "verifying" ? "Verifying on devnet…" : "Sign devnet memo"}</button>{sig ? <a href={`https://explorer.solana.com/tx/${sig}?cluster=devnet`} target="_blank" rel="noopener noreferrer" className="mono" data-testid="anchor-sig">{short(sig, 8)}</a> : null}</div> : null}
      {msg ? <div className={`banner ${state === "error" ? "err" : "ok"}`} data-testid="anchor-msg">{msg}</div> : null}
    </section>
  );
}
