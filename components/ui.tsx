"use client";
import Link from "next/link";
import type { Claim, Score, SourceRef } from "@/lib/types";

export const usd = (n: number | null | undefined) => {
  if (n === null || n === undefined || !Number.isFinite(n)) return "n/a";
  const a = Math.abs(n);
  if (a >= 1e9) return `$${(n / 1e9).toFixed(2)}B`; if (a >= 1e6) return `$${(n / 1e6).toFixed(2)}M`; if (a >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  if (a >= 1) return `$${n.toFixed(2)}`; if (a === 0) return "$0"; return `$${n.toPrecision(3)}`;
};
export const pct = (n: number | null | undefined, d = 1) => (n === null || n === undefined || !Number.isFinite(n) ? "n/a" : `${n > 0 ? "+" : ""}${n.toFixed(d)}%`);
export const cls = (n: number | null | undefined) => (n === null || n === undefined ? "" : n > 0 ? "up" : n < 0 ? "down" : "");
export const short = (a: string, n = 4) => (a.length > 2 * n + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a);
export function ago(iso: string | null | undefined) {
  if (!iso) return "n/a"; const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 90) return `${Math.round(s)}s ago`; if (s < 5400) return `${Math.round(s / 60)} min ago`; if (s < 172800) return `${(s / 3600).toFixed(1)} h ago`; return `${Math.round(s / 86400)} d ago`;
}
export const wib = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }) + " UTC" : "n/a");

const VIA: Record<string, string> = { "coingecko-pro": "CoinGecko Pro API", "coingecko-demo": "CoinGecko Demo API", "coingecko-keyless": "CoinGecko public API", "geckoterminal-public": "CoinGecko on-chain (GeckoTerminal public API)", "solana-rpc": "Solana RPC" };
export function Src({ s }: { s?: SourceRef }) {
  if (!s) return null;
  return <span className="srcref" title={`${VIA[s.via] || s.via} · ${s.endpoint} · fetched ${s.fetchedAt}${s.stale ? " (stale cache)" : ""}`}>[{s.endpoint} · {ago(s.fetchedAt)}{s.stale ? " · stale" : ""}]</span>;
}
export const viaLabel = (v: string) => VIA[v] || v;

export function Claims({ items }: { items: Claim[] }) {
  return <ul className="claims">{items.map((c, i) => <li key={i}><span className={`k k-${c.kind}`}>{c.kind}</span><span>{c.text}<Src s={c.source} /></span></li>)}</ul>;
}
export function Verdict({ v }: { v: string }) { return <span className={`verdict v-${v.split(" ")[0]}`} data-testid="verdict">{v}</span>; }
export function ScoreBox({ label, n, kind }: { label: string; n: number; kind?: "r" | "c" }) {
  return <div className="score"><div className="n">{n}</div><div className="t">{label}</div><div className={`bar ${kind || ""}`}><i style={{ width: `${Math.max(0, Math.min(100, n))}%` }} /></div></div>;
}
export function Components({ s, risk }: { s: Score; risk?: boolean }) {
  return (
    <div className="comp">
      {s.components.map((c) => (
        <div key={c.key} style={{ display: "contents" }}>
          <div>{c.label} <span className="dim">({c.weight})</span>{c.missing ? <span className="tag" style={{ marginLeft: 6 }}>missing</span> : null}<div className={`bar ${risk ? "r" : ""}`}><i style={{ width: `${(c.points / c.weight) * 100}%` }} /></div></div>
          <div className="mono" style={{ textAlign: "right" }}>{c.points}/{c.weight}</div>
          <div className="e">{c.evidence}</div>
        </div>
      ))}
    </div>
  );
}
export function Steps({ steps }: { steps: { n: number; name: string; status: string; detail: string; ms: number }[] }) {
  return <div className="steps" data-testid="agent-steps">{steps.map((s) => <div className="step" key={s.n + s.name}><div className="no">{s.n}</div><div><div>{s.name}</div><div className="dim">{s.detail}</div></div><div className={`mono st-${s.status}`}>{s.status}</div></div>)}</div>;
}
export function TokenLink({ pool, children }: { pool: string; children: React.ReactNode }) { return <Link href={`/research/${pool}`}>{children}</Link>; }
export function Disclaimer() { return <p className="disc">Research tool, not financial advice. Scores describe measured data quality and risk at fetch time. They are not predictions and never guarantee safety or profit.</p>; }
