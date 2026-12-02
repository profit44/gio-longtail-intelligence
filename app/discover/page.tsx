"use client";
import { useMemo, useState } from "react";
import { useRadar } from "@/components/useRadar";
import StatusBar from "@/components/StatusBar";
import { Verdict, TokenLink, usd, pct, cls, Disclaimer } from "@/components/ui";
import { Attribution } from "@/components/Nav";

type Key = "opp" | "risk" | "conf" | "liq" | "vol" | "accel" | "age" | "ch24";
export default function Discover() {
  const { data, err, busy, refresh } = useRadar();
  const [sort, setSort] = useState<Key>("opp");
  const [filter, setFilter] = useState("ALL");
  const rows = useMemo(() => {
    const c = data?.scan.candidates || [];
    const val = (x: (typeof c)[number]): number => ({ opp: x.opportunity.score, risk: x.risk.score, conf: x.confidence.score, liq: x.pool.liquidityUsd ?? -1, vol: x.pool.volume.h24 ?? -1, accel: x.features.volAccel1h ?? -1, age: -(x.features.ageHours ?? 1e9), ch24: x.pool.change.h24 ?? -1e9 })[sort];
    return c.filter((x) => filter === "ALL" || x.verdict === filter).sort((a, b) => val(b) - val(a));
  }, [data, sort, filter]);
  const th = (k: Key, l: string) => <th onClick={() => setSort(k)} style={{ color: sort === k ? "var(--acc2)" : undefined }}>{l}{sort === k ? " ↓" : ""}</th>;
  return (
    <>
      <section className="hero"><div className="row" style={{ justifyContent: "space-between" }}><h1>Token discovery table</h1><Attribution /></div><p>Every token that passed validation in the latest scan, with the raw features behind its scores. Click a column to sort and a token to open its research report.</p></section>
      {err ? <div className="banner err">Discovery unavailable: {err}</div> : null}
      <StatusBar d={data} busy={busy} onRefresh={refresh} />
      <div className="row" style={{ margin: "8px 0 12px" }}>{["ALL", "RESEARCH", "HIGH-RISK MOMENTUM", "WATCH", "NOISE"].map((f) => <button key={f} className={`btn small ${filter === f ? "" : "ghost"}`} onClick={() => setFilter(f)}>{f}</button>)}</div>
      <div className="panel scroll"><table className="tbl" data-testid="discovery-table"><thead><tr><th>Token</th><th>Verdict</th>{th("opp", "Opp")}{th("risk", "Risk")}{th("conf", "Conf")}<th>Price</th>{th("ch24", "24h")}<th>1h</th>{th("liq", "Liquidity")}{th("vol", "Vol 24h")}{th("accel", "Vol accel 1h")}<th>Trades/wallet</th>{th("age", "Pool age")}<th>Source</th></tr></thead><tbody>
        {rows.map((c) => <tr key={c.pool.address}>
          <td><TokenLink pool={c.pool.address}><b>{c.pool.baseToken.symbol}</b></TokenLink> <span className="dim">{c.pool.dex}</span></td>
          <td><Verdict v={c.verdict} /></td><td>{c.opportunity.score}</td><td>{c.risk.score}</td><td>{c.confidence.score}</td>
          <td>{usd(c.pool.priceUsd)}</td><td className={cls(c.pool.change.h24)}>{pct(c.pool.change.h24)}</td><td className={cls(c.pool.change.h1)}>{pct(c.pool.change.h1)}</td>
          <td>{usd(c.pool.liquidityUsd)}</td><td>{usd(c.pool.volume.h24)}</td><td>{c.features.volAccel1h?.toFixed(2) ?? "n/a"}×</td><td>{c.features.tradesPerTrader24?.toFixed(1) ?? "n/a"}</td>
          <td>{c.features.ageHours === null ? "n/a" : c.features.ageHours < 48 ? `${c.features.ageHours.toFixed(1)}h` : `${Math.round(c.features.ageHours / 24)}d`}</td>
          <td>{c.origin.map((o) => <span key={o} className="tag" style={{ marginRight: 4 }}>{o}</span>)}{c.trendingOnCoinGecko ? <span className="tag">CG trending</span> : null}</td>
        </tr>)}
      </tbody></table></div>
      <Disclaimer />
    </>
  );
}
