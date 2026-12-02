"use client";
import { useEffect, useState } from "react";
import { wib, viaLabel } from "@/components/ui";
import { Attribution } from "@/components/Nav";
export default function Health() {
  const [d, setD] = useState<any>(null);
  const load = () => fetch("/api/health").then((r) => r.json()).then(setD).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 20_000); return () => clearInterval(t); }, []);
  if (!d) return <div className="skel" style={{ marginTop: 20 }} />;
  return (
    <>
      <section className="hero"><div className="row" style={{ justifyContent: "space-between" }}><h1>API health &amp; usage</h1><Attribution /></div><p>Live status of every data source, how each CoinGecko endpoint is being served (tier, cache, retries) and the most recent calls. Refreshes every 20 s. API keys are never shown.</p></section>
      <div className="grid g4" data-testid="health">
        <div className="panel kpi"><div className={`v ${d.coingecko.ping.ok ? "up" : "down"}`}>{d.coingecko.ping.ok ? "UP" : "DOWN"}</div><div className="l">CoinGecko /ping · {d.coingecko.ping.ms} ms{d.coingecko.ping.cached ? " (cached)" : ""}</div></div>
        <div className="panel kpi"><div className="v">{d.coingecko.mode}</div><div className="l">API mode · key configured: {d.coingecko.keyConfigured ? `yes (${d.coingecko.plan})` : "no"}{d.coingecko.keyRejected ? " · KEY REJECTED, fell back to keyless" : ""}</div></div>
        <div className="panel kpi"><div className={`v ${d.solana.slot.ok ? "up" : "down"}`}>{d.solana.slot.ok ? d.solana.slot.slot.toLocaleString("en-US") : "DOWN"}</div><div className="l">Solana mainnet slot · {d.solana.rpc} · {d.solana.slot.ms} ms</div></div>
        <div className="panel kpi"><div className="v">{d.snapshot ? d.snapshot.candidates : 0}</div><div className="l">fallback snapshot · {d.snapshot ? wib(d.snapshot.generatedAt) : "none"}</div></div>
      </div>
      <section className="panel scroll" style={{ marginTop: 14 }}><h2>CoinGecko endpoints used</h2><table className="tbl" data-testid="endpoints"><thead><tr><th>Endpoint</th><th>Min plan</th><th>Keyless route</th><th>Cache TTL</th><th>Calls</th><th>Cache hits</th><th>Retries</th><th>Errors</th><th>Last status</th><th>Purpose</th></tr></thead><tbody>
        {d.endpoints.map((e: any) => <tr key={e.id}><td className="mono">{e.path}</td><td>{e.minPlan}</td><td>{e.keylessCg ? "CoinGecko public" : e.gtFallback ? "GeckoTerminal public" : "needs key"}</td><td>{e.ttlSec}s</td><td>{e.stats?.calls ?? 0}</td><td>{e.stats?.cacheHits ?? 0}</td><td>{e.stats?.retries ?? 0}</td><td>{e.stats?.errors ?? 0}</td><td>{e.stats?.lastStatus ?? "–"}</td><td className="dim" style={{ whiteSpace: "normal", minWidth: 260 }}>{e.purpose}</td></tr>)}
      </tbody></table></section>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <section className="panel scroll"><h2>Recent CoinGecko calls (this instance)</h2><table className="tbl"><thead><tr><th>At (UTC)</th><th>Endpoint</th><th>Served by</th><th>Status</th><th>ms</th></tr></thead><tbody>{d.calls.map((c: any, i: number) => <tr key={i}><td>{wib(c.at)}</td><td>{c.endpoint}</td><td>{viaLabel(c.source)}</td><td>{String(c.status)}</td><td>{c.ms}</td></tr>)}</tbody></table>{!d.calls.length ? <p className="dim">No calls yet on this server instance (serverless instances start empty).</p> : null}</section>
        <section className="panel scroll"><h2>Recent Solana RPC calls</h2><table className="tbl"><thead><tr><th>At (UTC)</th><th>Method</th><th>OK</th><th>ms</th><th>Note</th></tr></thead><tbody>{d.rpcCalls.map((c: any, i: number) => <tr key={i}><td>{wib(c.at)}</td><td>{c.method}</td><td>{c.ok ? "yes" : "no"}</td><td>{c.ms}</td><td className="dim">{c.note ?? ""}</td></tr>)}</tbody></table></section>
      </div>
      <p className="dim">Checked {wib(d.at)}. Optional LLM narration: {d.llm ? "enabled" : "disabled (deterministic agent only)"}.</p>
    </>
  );
}
