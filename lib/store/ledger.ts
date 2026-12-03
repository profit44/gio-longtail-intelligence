import { RULES_VERSION } from "../engine/scoring";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { RadarScan } from "../agent/pipeline";

/** One compact, append-only, hash-chained record per radar scan. */
export interface LedgerCandidate { pool: string; token: string; symbol: string | null; dex: string | null; priceUsd: number | null; liquidityUsd: number | null; opp: number; risk: number; conf: number; verdict: string; deep: boolean }
export interface LedgerRecord { v: 1; seq: number; scanId: string; at: string; mode: string; agent: string; rules?: string; candidates: LedgerCandidate[]; prevHash: string; hash: string }
export const GENESIS = "0".repeat(64);

export function recordHash(r: Omit<LedgerRecord, "hash">): string {
  const { v, seq, scanId, at, mode, agent, rules, candidates, prevHash } = r;
  // `rules` (scoring rules version) exists from seq 4 onwards; older records hash exactly as before.
  const body = rules === undefined ? { v, seq, scanId, at, mode, agent, candidates, prevHash } : { v, seq, scanId, at, mode, agent, rules, candidates, prevHash };
  return crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex");
}

export function toLedgerCandidates(scan: RadarScan): LedgerCandidate[] {
  return scan.candidates.map((c) => ({
    pool: c.pool.address, token: c.pool.baseToken.address, symbol: c.pool.baseToken.symbol, dex: c.pool.dex,
    priceUsd: c.pool.priceUsd, liquidityUsd: c.pool.liquidityUsd, opp: c.opportunity.score, risk: c.risk.score, conf: c.confidence.score, verdict: c.verdict, deep: Boolean(c.deep),
  }));
}

export function verifyChain(records: LedgerRecord[]): { ok: boolean; count: number; brokenAt: number | null; reason?: string } {
  let prev = GENESIS;
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.prevHash !== prev) return { ok: false, count: records.length, brokenAt: i, reason: "prevHash mismatch" };
    const { hash, ...rest } = r;
    if (recordHash(rest) !== hash) return { ok: false, count: records.length, brokenAt: i, reason: "hash mismatch (record was modified)" };
    if (r.seq !== i) return { ok: false, count: records.length, brokenAt: i, reason: "sequence gap" };
    prev = hash;
  }
  return { ok: true, count: records.length, brokenAt: null };
}

export interface Store { kind: string; list(): Promise<LedgerRecord[]>; append(scan: RadarScan, agent: string): Promise<LedgerRecord> }

function nextRecord(prev: LedgerRecord | undefined, scan: RadarScan, agent: string): LedgerRecord {
  const base = { v: 1 as const, seq: prev ? prev.seq + 1 : 0, scanId: scan.scanId, at: scan.generatedAt, mode: scan.mode, agent, rules: RULES_VERSION, candidates: toLedgerCandidates(scan), prevHash: prev ? prev.hash : GENESIS };
  return { ...base, hash: recordHash(base) };
}

/** JSONL file store: one record per line, never rewritten (append-only via fs.appendFileSync). */
export class JsonlStore implements Store {
  kind = "jsonl";
  constructor(public file: string) {}
  async list(): Promise<LedgerRecord[]> {
    if (!fs.existsSync(this.file)) return [];
    return fs.readFileSync(this.file, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
  }
  async append(scan: RadarScan, agent: string) {
    const all = await this.list();
    const rec = nextRecord(all.at(-1), scan, agent);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.appendFileSync(this.file, JSON.stringify(rec) + "\n");
    return rec;
  }
}

/** SQLite store (node:sqlite). UPDATE and DELETE are blocked by triggers: history cannot be rewritten. */
export class SqliteStore implements Store {
  kind = "sqlite";
  private db: any;
  constructor(file: string, DatabaseSync: any) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS scans (seq INTEGER PRIMARY KEY, scan_id TEXT NOT NULL, at TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, prev_hash TEXT NOT NULL, body TEXT NOT NULL);
      CREATE TRIGGER IF NOT EXISTS scans_no_update BEFORE UPDATE ON scans BEGIN SELECT RAISE(ABORT, 'append-only ledger: updates are not allowed'); END;
      CREATE TRIGGER IF NOT EXISTS scans_no_delete BEFORE DELETE ON scans BEGIN SELECT RAISE(ABORT, 'append-only ledger: deletes are not allowed'); END;`);
  }
  async list(): Promise<LedgerRecord[]> { return this.db.prepare("SELECT body FROM scans ORDER BY seq").all().map((r: any) => JSON.parse(r.body)); }
  async append(scan: RadarScan, agent: string) {
    const last = this.db.prepare("SELECT body FROM scans ORDER BY seq DESC LIMIT 1").get();
    const rec = nextRecord(last ? JSON.parse(last.body) : undefined, scan, agent);
    this.db.prepare("INSERT INTO scans (seq, scan_id, at, hash, prev_hash, body) VALUES (?, ?, ?, ?, ?, ?)").run(rec.seq, rec.scanId, rec.at, rec.hash, rec.prevHash, JSON.stringify(rec));
    return rec;
  }
  raw() { return this.db; }
}

let singleton: Store | null = null;
/** Local: SQLite at data/gio.db. Serverless (read-only FS): JSONL in /tmp. STORE=jsonl|sqlite overrides. */
export async function getStore(env: Record<string, string | undefined> = process.env): Promise<Store> {
  if (singleton) return singleton;
  const serverless = Boolean(env.VERCEL);
  const want = (env.STORE || (serverless ? "jsonl" : "sqlite")).toLowerCase();
  const dir = serverless ? "/tmp/gio" : path.join(process.cwd(), "data");
  if (want === "sqlite") {
    try {
      const mod: any = await import("node:sqlite");
      singleton = new SqliteStore(env.SQLITE_PATH || path.join(dir, "gio.db"), mod.DatabaseSync);
      return singleton;
    } catch { /* node:sqlite unavailable → fall through */ }
  }
  singleton = new JsonlStore(env.LEDGER_FILE || path.join(dir, serverless ? "session-ledger.jsonl" : "local-ledger.jsonl"));
  return singleton;
}
export function __resetStore() { singleton = null; }

/** The public, agent-written ledger committed to the repo by the scheduled GitHub Action. */
export const BUNDLED_LEDGER = path.join(process.cwd(), "data", "ledger.jsonl");
export async function loadPublicLedger(env: Record<string, string | undefined> = process.env, fetchImpl: typeof fetch = fetch): Promise<{ records: LedgerRecord[]; source: string }> {
  const url = env.LEDGER_URL;
  if (url) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
      const res = await fetchImpl(url, { signal: ctl.signal, cache: "no-store" }); clearTimeout(t);
      if (res.ok) { const text = await res.text(); const recs = text.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)); if (recs.length) return { records: recs, source: "github (live ledger)" }; }
    } catch { /* fall back to bundled copy */ }
  }
  if (fs.existsSync(BUNDLED_LEDGER)) return { records: await new JsonlStore(BUNDLED_LEDGER).list(), source: "bundled with this deployment" };
  return { records: [], source: "none" };
}
