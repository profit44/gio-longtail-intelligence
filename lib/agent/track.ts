import type { CgConfig } from "../cg/client";
import * as D from "../data";
import { loadPublicLedger, verifyChain, type LedgerRecord } from "../store/ledger";
import { grade, tokensToPrice } from "../engine/tracker";
import { effectiveMode } from "../cg/client";

export async function trackRecord(cfg: CgConfig, env = process.env, opts: { horizonHours?: number; records?: LedgerRecord[] } = {}) {
  const { records, source } = opts.records ? { records: opts.records, source: "provided" } : await loadPublicLedger(env);
  const chain = verifyChain(records);
  const max = effectiveMode(cfg) === "pro" ? 300 : 60;
  const horizon = opts.horizonHours ?? 6;
  const due = records.filter((r) => Date.now() - Date.parse(r.at) >= horizon * 3600_000);
  const want = tokensToPrice(due, max); // only discoveries old enough to grade cost an API call
  const prices: Record<string, number> = {}; const liquidity: Record<string, number | null> = {};
  const warnings: string[] = []; const sources = [];
  for (let i = 0; i < want.length; i += 30) {
    try { const r = await D.fetchTokensMulti(cfg, want.slice(i, i + 30)); sources.push(r.ref); for (const m of r.value) { if (m.priceUsd !== null) prices[m.address] = m.priceUsd; liquidity[m.address] = m.liquidityUsd; } }
    catch (e) { warnings.push(`price batch ${i / 30 + 1}: ${(e as Error).message}`); }
  }
  // tokens whose batch failed are NOT CHECKED (not "dead"): only count as requested the batches that answered
  const answered = new Set<string>();
  for (let i = 0; i < want.length; i += 30) if (!warnings.some((w) => w.startsWith(`price batch ${i / 30 + 1}:`))) want.slice(i, i + 30).forEach((t) => answered.add(t));
  const g = grade(records, prices, Date.now(), horizon, answered, liquidity);
  return { ledgerSource: source, chain, firstScanAt: records[0]?.at ?? null, lastScanAt: records.at(-1)?.at ?? null, summary: g.summary, items: g.items.filter((i) => i.outcome !== "NOT CHECKED").sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 200), sources, warnings };
}
