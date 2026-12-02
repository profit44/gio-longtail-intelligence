"use client";
import type { Candidate } from "@/lib/agent/pipeline";
import { Claims, ScoreBox, Verdict, TokenLink, usd, pct, cls } from "./ui";
export default function OpportunityCard({ c }: { c: Candidate }) {
  const p = c.pool;
  return (
    <article className="card" data-testid="opp-card">
      <div className="head">
        {p.baseToken.image ? <img src={p.baseToken.image} alt="" loading="lazy" /> : <div style={{ width: 34, height: 34, borderRadius: "50%", background: "#1a2433" }} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="sym">{p.baseToken.symbol ?? "?"} <span className="sub">{p.name} · {p.dex}</span></div>
          <div className="sub">{usd(p.priceUsd)} · <span className={cls(p.change.h24)}>{pct(p.change.h24)} 24h</span> · liq {usd(p.liquidityUsd)} · FDV {usd(p.fdvUsd)}</div>
        </div>
        <Verdict v={c.verdict} />
      </div>
      <div className="scores"><ScoreBox label="Opportunity" n={c.opportunity.score} /><ScoreBox label="Risk" n={c.risk.score} kind="r" /><ScoreBox label="Confidence" n={c.confidence.score} kind="c" /></div>
      <div className="sec">What was discovered</div><div style={{ fontSize: 13 }}>{c.card.what}</div>
      <div className="sec">Why it is interesting</div><Claims items={c.card.why} />
      <div className="sec">What changed</div><Claims items={c.card.whatChanged} />
      <details><summary>Evidence ({c.card.evidence.length}) · Risks ({c.card.risks.length}) · Missing ({c.card.missing.length}) · Monitor next</summary>
        <div className="sec" style={{ marginTop: 8 }}>Evidence</div><Claims items={c.card.evidence} />
        <div className="sec" style={{ marginTop: 8 }}>Risks</div>{c.card.risks.length ? <Claims items={c.card.risks} /> : <div className="dim">No risk flag fired.</div>}
        <div className="sec" style={{ marginTop: 8 }}>Information missing</div><ul style={{ margin: "4px 0", paddingLeft: 18, color: "var(--mute)" }}>{c.card.missing.map((m, i) => <li key={i}>{m}</li>)}</ul>
        <div className="sec" style={{ marginTop: 8 }}>Monitor next</div><ul style={{ margin: "4px 0", paddingLeft: 18 }}>{c.card.monitorNext.map((m, i) => <li key={i}>{m}</li>)}</ul>
      </details>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="dim" style={{ fontSize: 11.5 }}>{c.deep ? "deep-dived: security, history, on-chain cross-check" : "screened only: security not yet verified"}</span>
        <TokenLink pool={p.address}><span className="btn small">Full research report →</span></TokenLink>
      </div>
    </article>
  );
}
