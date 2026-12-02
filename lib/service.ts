import "server-only";
import fs from "node:fs";
import path from "node:path";
import { configFromEnv } from "./cg/client";
import { rpcConfigFromEnv } from "./solana/rpc";
import { runRadar, type RadarScan } from "./agent/pipeline";
import { getStore } from "./store/ledger";

export const cg = () => configFromEnv();
export const sol = () => rpcConfigFromEnv();

let last: { scan: RadarScan; at: number } | null = null;
let running: Promise<RadarScan> | null = null;
let lastError: { at: number; message: string } | null = null;
export const RADAR_TTL_MS = 5 * 60_000;

export type ScanSource = "live" | "agent-snapshot";
let remoteSnap: { at: number; v: RadarScan | null } | null = null;

/** Last snapshot written by the scheduled agent: from GitHub (SNAPSHOT_URL) if set, else the copy bundled at build time. */
export async function snapshot(): Promise<RadarScan | null> {
  const url = process.env.SNAPSHOT_URL;
  if (url) {
    if (remoteSnap && Date.now() - remoteSnap.at < 120_000 && remoteSnap.v) return remoteSnap.v;
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000);
      const r = await fetch(url, { signal: ctl.signal, cache: "no-store" }); clearTimeout(t);
      if (r.ok) { const v = (await r.json()) as RadarScan; if (v?.candidates?.length) { remoteSnap = { at: Date.now(), v }; return v; } }
    } catch { /* fall through */ }
  }
  try { return JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "latest-scan.json"), "utf8")); } catch { return null; }
}

function startLive(): Promise<RadarScan> {
  running ||= runRadar(cg(), sol())
    .then(async (scan) => {
      if (!scan.candidates.length) throw new Error(scan.warnings.join("; ") || "no candidates");
      last = { scan, at: Date.now() }; lastError = null;
      try { await (await getStore()).append(scan, "web/on-demand"); } catch { /* session store is best-effort */ }
      return scan;
    })
    .catch((e) => { lastError = { at: Date.now(), message: (e as Error).message }; throw e; })
    .finally(() => { running = null; });
  return running;
}

export interface RadarResponse { scan: RadarScan; source: ScanSource; ageSec: number; refreshing: boolean; note?: string }

/**
 * Serve the radar fast and honestly:
 *  - fresh live scan in memory (≤5 min) → return it
 *  - wait=true → run a live scan now and return it (≈20-50 s keyless)
 *  - otherwise → return the agent's last snapshot immediately, labelled, and start a live scan in the background
 */
export async function radar(opts: { wait?: boolean; force?: boolean; background?: (p: Promise<unknown>) => void } = {}): Promise<RadarResponse> {
  const age = (t: number) => Math.round((Date.now() - t) / 1000);
  if (!opts.force && last && Date.now() - last.at < RADAR_TTL_MS) return { scan: last.scan, source: "live", ageSec: age(last.at), refreshing: Boolean(running) };
  if (opts.wait || opts.force) {
    try { const scan = await startLive(); return { scan, source: "live", ageSec: 0, refreshing: false }; }
    catch (e) {
      if (last) return { scan: last.scan, source: "live", ageSec: age(last.at), refreshing: false, note: `refresh failed (${(e as Error).message}); showing the previous live scan` };
      const snap = await snapshot();
      if (snap) return { scan: snap, source: "agent-snapshot", ageSec: age(Date.parse(snap.generatedAt)), refreshing: false, note: `live scan failed (${(e as Error).message}); showing the scheduled agent's last snapshot` };
      throw e;
    }
  }
  const p = startLive().catch(() => null);
  opts.background?.(p);
  if (last) return { scan: last.scan, source: "live", ageSec: age(last.at), refreshing: true, note: "a newer live scan is running" };
  const snap = await snapshot();
  if (snap) return { scan: snap, source: "agent-snapshot", ageSec: age(Date.parse(snap.generatedAt)), refreshing: true, note: lastError ? `last live attempt failed: ${lastError.message}` : "live scan running in the background; this view updates when it finishes" };
  const scan = await p; // no snapshot at all: wait for the live run
  if (!scan) throw new Error(lastError?.message || "live scan failed and no snapshot is available");
  return { scan, source: "live", ageSec: 0, refreshing: false };
}
