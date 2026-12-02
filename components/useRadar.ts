"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RadarScan } from "@/lib/agent/pipeline";
export interface RadarResp { scan: RadarScan; source: "live" | "agent-snapshot"; ageSec: number; refreshing: boolean; note?: string }
export function useRadar() {
  const [data, setData] = useState<RadarResp | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const polls = useRef(0);
  const load = useCallback(async (q = "") => {
    setBusy(true);
    try {
      const r = await fetch(`/api/radar${q}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setData(j); setErr(null);
      if (j.refreshing && polls.current < 12) { polls.current++; setTimeout(() => load(), 9000); }
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { data, err, busy, refresh: () => { polls.current = 0; return load("?fresh=1&wait=1"); } };
}
