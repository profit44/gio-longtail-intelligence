"use client";
import { ago, wib } from "./ui";
import type { RadarResp } from "./useRadar";
export default function StatusBar({ d, busy, onRefresh }: { d: RadarResp | null; busy: boolean; onRefresh?: () => void }) {
  if (!d) return null;
  const live = d.source === "live";
  return (
    <>
      <div className="status" data-testid="status">
        <span className={`pill ${live ? "live" : "snap"}`} data-testid="data-source"><span className="dot" />{live ? "LIVE SCAN" : "AGENT SNAPSHOT (not live)"}</span>
        <span className="pill" title={wib(d.scan.generatedAt)}>generated {ago(d.scan.generatedAt)}</span>
        <span className="pill">API mode: {d.scan.mode}</span>
        <span className="pill">scan {d.scan.scanId}</span>
        <span className="pill">{(d.scan.durationMs / 1000).toFixed(1)}s agent run</span>
        {d.refreshing ? <span className="pill live"><span className="dot" />live refresh running…</span> : null}
        {onRefresh ? <button className="btn ghost small" onClick={onRefresh} disabled={busy} data-testid="refresh">{busy ? "Scanning… (≈30-60s)" : "Run agent now"}</button> : null}
      </div>
      {!live ? <div className="banner" data-testid="snapshot-banner">This is the last snapshot written by the scheduled agent at {wib(d.scan.generatedAt)}, not a live response. {d.note}</div> : d.note ? <div className="banner">{d.note}</div> : null}
      {d.scan.warnings.length ? <details className="banner"><summary>{d.scan.warnings.length} API warning(s) during this scan</summary><ul>{d.scan.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></details> : null}
    </>
  );
}
