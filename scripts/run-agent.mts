/**
 * Autonomous agent run (used by the scheduled GitHub Action and locally):
 *   1. runs the Long-Tail Opportunity Radar on live CoinGecko + Solana data
 *   2. appends a hash-chained record to data/ledger.jsonl (public, append-only) and to the local SQLite store
 *   3. writes data/latest-scan.json, the last-known-good snapshot the app shows if the APIs are down
 *   4. grades the past ledger against current prices and writes data/track-summary.json
 *   npm run agent:run
 */
import fs from "node:fs";
import path from "node:path";
import { runRadar } from "../lib/agent/pipeline";
import { configFromEnv, callLog } from "../lib/cg/client";
import { rpcConfigFromEnv } from "../lib/solana/rpc";
import { JsonlStore, getStore, verifyChain } from "../lib/store/ledger";
import { trackRecord } from "../lib/agent/track";

const cfg = configFromEnv();
const rpcCfg = rpcConfigFromEnv();
const agent = process.env.GITHUB_ACTIONS ? "github-actions/scheduled" : "local/manual";
// Min-interval guard: several triggers (cron, self-relay, manual) may fire close together. If the public ledger already
// has a record younger than MIN_INTERVAL_MIN, skip without scanning or writing (no double entries, no wasted credits).
const minInterval = Number(process.env.MIN_INTERVAL_MIN || 0);
if (minInterval > 0 && !process.env.FORCE_SCAN) {
  const last = (await new JsonlStore(path.join(process.cwd(), "data", "ledger.jsonl")).list()).at(-1);
  const ageMin = last ? (Date.now() - Date.parse(last.at)) / 60000 : Infinity;
  if (ageMin < minInterval) { console.log(`guard: last record seq ${last!.seq} is ${ageMin.toFixed(0)} min old (< ${minInterval}); skipping this trigger.`); process.exit(0); }
}
const scan = await runRadar(cfg, rpcCfg);
console.log(`scan ${scan.scanId} mode=${scan.mode} ${scan.candidates.length} candidates in ${scan.durationMs}ms`);
for (const s of scan.steps) console.log(`  ${s.n}. [${s.status}] ${s.name}: ${s.detail}`);
if (scan.warnings.length) console.log("warnings:", scan.warnings);
if (!scan.candidates.length) { console.error("No candidates: not writing an empty ledger record."); process.exit(2); }

const pub = new JsonlStore(path.join(process.cwd(), "data", "ledger.jsonl"));
const before = verifyChain(await pub.list());
if (!before.ok) { console.error("Ledger chain is broken; refusing to append:", before); process.exit(3); }
const rec = await pub.append(scan, agent);
console.log(`ledger: appended seq ${rec.seq} hash ${rec.hash.slice(0, 16)}…`);
try { const local = await getStore(); if (local.kind === "sqlite") { await local.append(scan, agent); console.log("sqlite: appended"); } } catch (e) { console.warn("sqlite store skipped:", (e as Error).message); }
fs.writeFileSync(path.join(process.cwd(), "data", "latest-scan.json"), JSON.stringify({ ...scan, snapshot: true }, null, 0));
const tr = await trackRecord(cfg, { ...process.env, LEDGER_URL: "" }, {});
fs.writeFileSync(path.join(process.cwd(), "data", "track-summary.json"), JSON.stringify({ at: new Date().toISOString(), chain: tr.chain, summary: tr.summary }, null, 2));
console.log("track record:", JSON.stringify(tr.summary));
console.log(`CoinGecko calls this run: ${callLog().filter((c) => typeof c.status === "number").length}`);
