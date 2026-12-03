import { ENDPOINTS, type EndpointId } from "./endpoints";

export const CG_PUBLIC = "https://api.coingecko.com/api/v3";
export const CG_PRO = "https://pro-api.coingecko.com/api/v3";
export const GT_PUBLIC = "https://api.geckoterminal.com/api/v2";

export type CgMode = "pro" | "demo" | "keyless";
export type SourceTag = "coingecko-pro" | "coingecko-demo" | "coingecko-keyless" | "geckoterminal-public";
export type CgErrorKind = "auth" | "plan" | "rate-limit" | "timeout" | "network" | "server" | "not-found" | "bad-request" | "parse";

export class CgError extends Error {
  constructor(public kind: CgErrorKind, message: string, public httpStatus: number | null = null) {
    super(message);
    this.name = "CgError";
  }
}

export interface CgConfig {
  apiKey?: string;
  plan: "pro" | "demo";
  timeoutMs: number;
  maxRetries: number;
  fetchImpl?: typeof fetch;
  /** spacing between calls per host in ms (rate-limit respect); override in tests */
  spacingMs?: Partial<Record<SourceTag, number>>;
  sleep?: (ms: number) => Promise<void>;
}

export function configFromEnv(env: Record<string, string | undefined> = process.env): CgConfig {
  // COINGECKO_APY_KEY is a tolerated alias (typo) for the existing production Vercel variable: Vercel cannot rename
  // a Sensitive variable, so we accept it last rather than re-handling the secret. Canonical name: COINGECKO_API_KEY.
  const key = (env.COINGECKO_API_KEY || env.CG_API_KEY || env.COINGECKO_APY_KEY || "").trim();
  const plan = (env.COINGECKO_API_PLAN || "pro").toLowerCase() === "demo" ? "demo" : "pro";
  return {
    apiKey: key || undefined,
    plan,
    timeoutMs: Number(env.COINGECKO_TIMEOUT_MS) > 0 ? Number(env.COINGECKO_TIMEOUT_MS) : 9000,
    maxRetries: env.COINGECKO_MAX_RETRIES !== undefined ? Math.max(0, Number(env.COINGECKO_MAX_RETRIES) || 0) : 2,
    ...(env.COINGECKO_SPACING_MS !== undefined ? { spacingMs: Object.fromEntries((["coingecko-pro", "coingecko-demo", "coingecko-keyless", "geckoterminal-public"] as const).map((k) => [k, Number(env.COINGECKO_SPACING_MS) || 0])) } : {}),
  };
}

export const DEFAULT_SPACING: Record<SourceTag, number> = {
  "coingecko-pro": 150, // Analyst: 500 calls/min
  "coingecko-demo": 2100, // Demo: 30 calls/min
  "coingecko-keyless": 2600, // public keyless: conservative
  "geckoterminal-public": 2600, // GT public: 30 calls/min documented; we stay under it
};

// ---------- runtime state (per server instance) ----------
interface CacheEntry { data: any; fetchedAt: number; source: SourceTag; url: string }
const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<CgResult>>();
const lanes = new Map<string, Promise<void>>();
const lastCall = new Map<string, number>();
let keyRejected = false; // flips if the configured key returns 401: we degrade to keyless and say so

export interface CallRecord { at: string; endpoint: string; source: SourceTag; status: number | "cache" | "stale" | "error"; ms: number; note?: string }
const CALL_LOG: CallRecord[] = [];
const STATS: Record<string, { calls: number; cacheHits: number; staleServed: number; errors: number; retries: number; lastStatus?: number | string; lastAt?: string }> = {};
function stat(id: string) { return (STATS[id] ||= { calls: 0, cacheHits: 0, staleServed: 0, errors: 0, retries: 0 }); }
function log(r: CallRecord) { CALL_LOG.push(r); if (CALL_LOG.length > 80) CALL_LOG.shift(); }
export function callLog() { return [...CALL_LOG].reverse(); }
export function endpointStats() { return JSON.parse(JSON.stringify(STATS)); }
export function keyWasRejected() { return keyRejected; }
export function __resetClientState() { cache.clear(); inflight.clear(); lanes.clear(); lastCall.clear(); CALL_LOG.length = 0; for (const k of Object.keys(STATS)) delete STATS[k]; keyRejected = false; }

export function effectiveMode(cfg: CgConfig): CgMode {
  if (!cfg.apiKey || keyRejected) return "keyless";
  return cfg.plan;
}

export interface CgResult { data: any; source: SourceTag; fetchedAt: string; cached: boolean; stale: boolean; endpoint: EndpointId; url: string }

function fill(path: string, p: Record<string, string>) {
  return path.replace(/:([a-zA-Z]+)/g, (_, k) => {
    const v = p[k];
    if (v === undefined) throw new CgError("bad-request", `missing path param ${k}`);
    if (!/^[A-Za-z0-9_,.\-]+$/.test(v)) throw new CgError("bad-request", `invalid path param ${k}`);
    return encodeURIComponent(v).replace(/%2C/g, ",");
  });
}

/** Resolve where a call goes in the current mode. Throws `plan` if the endpoint can't be served. */
export function route(cfg: CgConfig, id: EndpointId, pathParams: Record<string, string> = {}, query: Record<string, string | number | undefined> = {}, forceGt = false) {
  const ep = ENDPOINTS[id] as (typeof ENDPOINTS)[EndpointId] & { gtPath?: string };
  const mode = effectiveMode(cfg);
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "") qs.set(k, String(v));
  const q = qs.toString() ? `?${qs}` : "";
  if (mode === "pro") return { url: `${CG_PRO}${fill(ep.path, pathParams)}${q}`, source: "coingecko-pro" as SourceTag, headers: { "x-cg-pro-api-key": cfg.apiKey! } };
  if (mode === "demo") {
    if (ep.minPlan === "analyst") throw new CgError("plan", `${ep.path} needs a paid (Analyst+) plan`, 403);
    return { url: `${CG_PUBLIC}${fill(ep.path, pathParams)}${q}`, source: "coingecko-demo" as SourceTag, headers: { "x-cg-demo-api-key": cfg.apiKey! } };
  }
  if (ep.keylessCg && !forceGt) return { url: `${CG_PUBLIC}${fill(ep.path, pathParams)}${q}`, source: "coingecko-keyless" as SourceTag, headers: {} as Record<string, string> };
  if (ep.gtPath) return { url: `${GT_PUBLIC}${fill(ep.gtPath, pathParams)}${q}`, source: "geckoterminal-public" as SourceTag, headers: {} as Record<string, string> };
  throw new CgError("plan", `${ep.path} needs a CoinGecko API key (${ep.minPlan} plan or higher)`, 401);
}

export function classify(status: number): CgErrorKind {
  if (status === 401) return "auth";
  if (status === 403) return "plan";
  if (status === 404) return "not-found";
  if (status === 429) return "rate-limit";
  if (status === 400 || status === 422) return "bad-request";
  return "server";
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function paced<T>(cfg: CgConfig, source: SourceTag, fn: () => Promise<T>): Promise<T> {
  const spacing = cfg.spacingMs?.[source] ?? DEFAULT_SPACING[source];
  const sleep = cfg.sleep || realSleep;
  const prev = lanes.get(source) || Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((r) => (release = r));
  lanes.set(source, prev.then(() => mine));
  await prev;
  try {
    const wait = (lastCall.get(source) || 0) + spacing - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall.set(source, Date.now());
    return await fn();
  } finally { release(); }
}

function cacheKey(url: string) { return url; } // key never appears in URLs (header auth)

/**
 * Fetch one CoinGecko resource: cache (TTL) → in-flight dedupe → paced HTTP with retry on 429/5xx/timeout
 * (honours Retry-After) → stale fallback (up to 6h) if every attempt fails.
 */
export async function cgGet(cfg: CgConfig, id: EndpointId, pathParams: Record<string, string> = {}, query: Record<string, string | number | undefined> = {}, opts: { ttlSec?: number; noCache?: boolean } = {}): Promise<CgResult> {
  const ep = ENDPOINTS[id];
  const r = route(cfg, id, pathParams, query);
  const key = cacheKey(r.url);
  const ttl = (opts.ttlSec ?? ep.ttlSec) * 1000;
  const hit = cache.get(key);
  const s = stat(id);
  if (!opts.noCache && hit && Date.now() - hit.fetchedAt < ttl) {
    s.cacheHits++;
    log({ at: new Date().toISOString(), endpoint: id, source: hit.source, status: "cache", ms: 0 });
    return { data: hit.data, source: hit.source, fetchedAt: new Date(hit.fetchedAt).toISOString(), cached: true, stale: false, endpoint: id, url: hit.url };
  }
  const existing = inflight.get(key);
  if (existing) return existing;
  const p = (async (): Promise<CgResult> => {
    try {
      const { json, source, url } = await fetchWithRetry(cfg, id, pathParams, query);
      const now = Date.now();
      cache.set(key, { data: json, fetchedAt: now, source, url });
      return { data: json, source, fetchedAt: new Date(now).toISOString(), cached: false, stale: false, endpoint: id, url };
    } catch (e) {
      const old = cache.get(key);
      if (old && Date.now() - old.fetchedAt < 6 * 3600_000 && !(e instanceof CgError && (e.kind === "not-found" || e.kind === "bad-request"))) {
        s.staleServed++;
        log({ at: new Date().toISOString(), endpoint: id, source: old.source, status: "stale", ms: 0, note: (e as Error).message });
        return { data: old.data, source: old.source, fetchedAt: new Date(old.fetchedAt).toISOString(), cached: true, stale: true, endpoint: id, url: old.url };
      }
      throw e;
    } finally { inflight.delete(key); }
  })();
  inflight.set(key, p);
  return p;
}

async function fetchWithRetry(cfg: CgConfig, id: EndpointId, p: Record<string, string>, q: Record<string, string | number | undefined>, forceGt = false): Promise<{ json: any; source: SourceTag; url: string }> {
  const r = route(cfg, id, p, q, forceGt);
  const s = stat(id);
  const f = cfg.fetchImpl || fetch;
  const sleep = cfg.sleep || realSleep;
  let last: CgError | null = null;
  for (let attempt = 0; attempt <= cfg.maxRetries; attempt++) {
    if (attempt > 0) s.retries++;
    const started = Date.now();
    let res: Response;
    try {
      res = await paced(cfg, r.source, async () => {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), cfg.timeoutMs);
        try { return await f(r.url, { headers: { Accept: "application/json", ...r.headers }, signal: ctl.signal, cache: "no-store" }); }
        finally { clearTimeout(timer); }
      });
    } catch (e: any) {
      s.calls++; s.errors++;
      last = new CgError(e?.name === "AbortError" ? "timeout" : "network", e?.name === "AbortError" ? `timeout after ${cfg.timeoutMs}ms` : "network error");
      log({ at: new Date().toISOString(), endpoint: id, source: r.source, status: "error", ms: Date.now() - started, note: last.message });
      if (attempt < cfg.maxRetries) { await sleep(backoff(attempt)); continue; }
      throw last;
    }
    s.calls++; s.lastStatus = res.status; s.lastAt = new Date().toISOString();
    log({ at: new Date().toISOString(), endpoint: id, source: r.source, status: res.status, ms: Date.now() - started });
    if (res.ok) {
      try { return { json: await res.json(), source: r.source, url: r.url }; }
      catch { s.errors++; throw new CgError("parse", "invalid JSON from CoinGecko", res.status); }
    }
    s.errors++;
    const kind = classify(res.status);
    let msg = `HTTP ${res.status}`;
    try { const j: any = await res.json(); msg = j?.status?.error_message || j?.error || j?.errors?.[0]?.title || msg; } catch { /* ignore */ }
    last = new CgError(kind, String(msg).slice(0, 200), res.status);
    if (kind === "auth" && (r.source === "coingecko-pro" || r.source === "coingecko-demo")) {
      // configured key rejected: degrade to keyless for the rest of this instance, retry once there
      keyRejected = true;
      return fetchWithRetry(cfg, id, p, q);
    }
    if (kind === "auth" && r.source === "coingecko-keyless" && (ENDPOINTS[id] as any).gtPath) {
      // CoinGecko's keyless on-chain access is intermittent: serve the same resource from the GeckoTerminal public API
      return fetchWithRetry(cfg, id, p, q, true);
    }
    if ((kind === "rate-limit" || kind === "server") && attempt < cfg.maxRetries) {
      const ra = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 15_000) : kind === "rate-limit" ? rateLimitBackoff(attempt) : backoff(attempt));
      continue;
    }
    throw last;
  }
  throw last || new CgError("server", "unknown failure");
}

/** 429s on the public tiers are per-minute windows: back off 5s, then 10s. */
export function rateLimitBackoff(attempt: number) { return Math.min(15_000, 5000 * 2 ** attempt); }
export function backoff(attempt: number) { return Math.min(8000, 1000 * 2 ** attempt) + Math.floor(Math.random() * 250); }
