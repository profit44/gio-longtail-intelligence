"use client";
import { useRadar } from "@/components/useRadar";
import StatusBar from "@/components/StatusBar";
import OpportunityCard from "@/components/OpportunityCard";
import { Steps, Disclaimer, usd, pct, cls } from "@/components/ui";
import { Attribution } from "@/components/Nav";

export default function Radar() {
  const { data, err, busy, refresh } = useRadar();
  const s = data?.scan;
  const order = { RESEARCH: 0, "HIGH-RISK MOMENTUM": 1, WATCH: 2, NOISE: 3 } as Record<string, number>;
  const top = s ? [...s.candidates].sort((a, b) => order[a.verdict] - order[b.verdict] || Number(Boolean(b.deep)) - Number(Boolean(a.deep)) || b.opportunity.score - a.opportunity.score).slice(0, 6) : [];
  const n = (v: string) => s?.candidates.filter((c) => c.verdict === v).length ?? 0;
  return (
    <>
      <section className="hero">
        <div className="row" style={{ justifyContent: "space-between" }}><h1>Long-Tail Opportunity Radar</h1><Attribution /></div>
        <p>An autonomous agent scans Solana&apos;s trending and newly created DEX pools on CoinGecko, verifies the leaders on-chain, and explains what it found: what changed, the evidence, the risks, and what is still unknown. Every claim is labelled <b>FACT</b>, <b>ESTIMATE</b> or <b>OPINION</b>.</p>
      </section>
      {err ? <div className="banner err" data-testid="error">Radar unavailable: {err}</div> : null}
      <StatusBar d={data} busy={busy} onRefresh={refresh} />
      {!s ? <div className="grid g3">{[0, 1, 2].map((i) => <div key={i} className="skel" />)}</div> : (
        <>
          <div className="grid g4" style={{ marginBottom: 14 }}>
            <div className="panel kpi"><div className="v">{s.candidates.length}</div><div className="l">tokens passed validation</div></div>
            <div className="panel kpi"><div className="v up">{n("RESEARCH")}</div><div className="l">RESEARCH (worth a human look)</div></div>
            <div className="panel kpi"><div className="v" style={{ color: "var(--warn)" }}>{n("HIGH-RISK MOMENTUM")}</div><div className="l">HIGH-RISK MOMENTUM</div></div>
            <div className="panel kpi"><div className={`v ${cls(s.regime?.mcapChange24h)}`}>{pct(s.regime?.mcapChange24h)}</div><div className="l">total crypto market cap, 24h (regime)</div></div>
          </div>
          <div className="grid" style={{ gridTemplateColumns: "minmax(0,1fr)", gap: 14 }}>
            <section>
              <h2 className="sec" style={{ fontSize: 12, margin: "6px 0 10px" }}>Opportunity intelligence cards</h2>
              <div className="grid g3" data-testid="cards">{top.map((c) => <OpportunityCard key={c.pool.address} c={c} />)}</div>
            </section>
            <div className="grid g2">
              <section className="panel"><h2>Agent run: 10-step pipeline <span className="tag">{s.scanId}</span></h2><Steps steps={s.steps} /></section>
              <section className="panel">
                <h2>Listed Solana long-tail movers <span className="tag">coins/markets</span></h2>
                <p className="dim" style={{ marginTop: -4 }}>CoinGecko-listed Solana-ecosystem coins ranked below #150, sorted by 24h volume / market cap.</p>
                <div className="scroll"><table className="tbl" data-testid="movers"><thead><tr><th>Coin</th><th>Rank</th><th>Price</th><th>24h</th><th>7d</th><th>Vol/MCap</th><th></th></tr></thead><tbody>
                  {s.listedMovers.map((m) => <tr key={m.id}><td>{m.symbol} <span className="dim">{m.name}</span></td><td>#{m.rank}</td><td>{usd(m.price)}</td><td className={cls(m.ch24h)}>{pct(m.ch24h)}</td><td className={cls(m.ch7d)}>{pct(m.ch7d)}</td><td>{m.turnover?.toFixed(2) ?? "n/a"}×</td><td>{m.trending ? <span className="tag">trending</span> : null}</td></tr>)}
                </tbody></table></div>
              </section>
            </div>
          </div>
          <Disclaimer />
        </>
      )}
    </>
  );
}
