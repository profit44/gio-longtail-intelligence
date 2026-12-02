/**
 * Records REAL request/response pairs for every CoinGecko endpoint and Solana RPC method GIO uses.
 * Keys are never written: header values are replaced by "<redacted>".
 *   npm run proof            -> submission/api-proof/<mode>-<UTC timestamp>/
 *   npm run proof -- --fixtures   also refreshes tests/fixtures/*.json (trimmed) for the offline test-suite
 */
import fs from "node:fs";
import path from "node:path";
import { configFromEnv, route, effectiveMode, DEFAULT_SPACING } from "../lib/cg/client";
import type { EndpointId } from "../lib/cg/endpoints";
import { DEFAULT_RPC, DEVNET_RPC, MEMO_PROGRAM, redactRpcUrl } from "../lib/solana/rpc";

const cfg = configFromEnv();
const mode = effectiveMode(cfg);
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) + "Z";
const out = path.join("submission", "api-proof", `${mode}-${stamp}`);
fs.mkdirSync(out, { recursive: true });
const fixtures = process.argv.includes("--fixtures");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const trim = (j: any, n = 20): any => {
  if (Array.isArray(j)) return j.slice(0, n).map((x) => trim(x, n));
  if (j && typeof j === "object") return Object.fromEntries(Object.entries(j).map(([k, v]) => [k, trim(v, k === "ohlcv_list" ? 72 : k === "prices" || k === "total_volumes" || k === "market_caps" ? 200 : n)]));
  return j;
};
const summary: any[] = [];
let i = 0;

async function cg(id: EndpointId, p: Record<string, string> = {}, q: Record<string, string | number> = {}, fixtureName?: string) {
  let r: ReturnType<typeof route>;
  try { r = route(cfg, id, p, q); } catch (e) { summary.push({ id, status: "not-routable", note: (e as Error).message }); return null; }
  await sleep(DEFAULT_SPACING[r.source] + 400);
  const t = Date.now();
  let status = 0, body: any = null, text = "";
  try {
    const res = await fetch(r.url, { headers: { Accept: "application/json", ...r.headers } });
    status = res.status; text = await res.text(); try { body = JSON.parse(text); } catch { body = text.slice(0, 500); }
  } catch (e) { body = { networkError: (e as Error).message }; }
  const ms = Date.now() - t;
  const rec = { endpoint: id, request: { method: "GET", url: r.url, headers: Object.fromEntries(Object.keys({ Accept: 1, ...r.headers }).map((k) => [k, k === "Accept" ? "application/json" : "<redacted>"])) }, response: { status, ms, receivedAt: new Date().toISOString(), servedBy: r.source, bytes: text.length, body: trim(body, 5) } };
  fs.writeFileSync(path.join(out, `${String(++i).padStart(2, "0")}-${id}.json`), JSON.stringify(rec, null, 2));
  if (fixtures && fixtureName && status === 200) fs.writeFileSync(path.join("tests", "fixtures", `${fixtureName}.json`), JSON.stringify(trim(body)));
  summary.push({ id, url: r.url.replace(/\?.*/, ""), servedBy: r.source, status, ms, bytes: text.length });
  console.log(`${status} ${id} via ${r.source} ${ms}ms`);
  return status === 200 ? body : null;
}

async function rpc(url: string, method: string, params: unknown[], fixtureName?: string) {
  await sleep(700);
  const t = Date.now();
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const body: any = await res.json().catch(() => null);
  const rec = { rpc: redactRpcUrl(url), request: { method, params }, response: { http: res.status, ms: Date.now() - t, receivedAt: new Date().toISOString(), body: trim(body, 5) } };
  fs.writeFileSync(path.join(out, `${String(++i).padStart(2, "0")}-rpc-${method}.json`), JSON.stringify(rec, null, 2));
  if (fixtures && fixtureName && body?.result !== undefined) fs.writeFileSync(path.join("tests", "fixtures", `${fixtureName}.json`), JSON.stringify(trim(body.result, 30)));
  const ok = body?.result !== undefined && !body?.error;
  summary.push({ id: `rpc:${method}`, url: redactRpcUrl(url), status: ok ? "ok" : `error ${body?.error?.code ?? res.status}`, ms: Date.now() - t });
  console.log(`${ok ? "ok " : "ERR"} rpc ${method} ${body?.error ? JSON.stringify(body.error).slice(0, 100) : ""}`);
  return body?.result;
}

if (fixtures) fs.mkdirSync(path.join("tests", "fixtures"), { recursive: true });
await cg("ping", {}, {}, "ping");
await cg("global", {}, {}, "global");
await cg("searchTrending", {}, {}, "search-trending");
await cg("coinsMarkets", {}, { vs_currency: "usd", category: "solana-ecosystem", order: "volume_desc", per_page: 100, page: 1, price_change_percentage: "1h,24h,7d" }, "coins-markets");
const tp = await cg("trendingPools", {}, { include: "base_token,quote_token,dex", page: 1 }, "trending-pools");
await cg("newPools", {}, { include: "base_token,quote_token,dex", page: 1 }, "new-pools");
const first = tp?.data?.find((d: any) => !String(d.relationships?.base_token?.data?.id).endsWith("So11111111111111111111111111111111111111112")) || tp?.data?.[0];
const pool = first?.attributes?.address || "Fe7bpDYCs74GqiCUF14HwgUMToPKV1d9mDYVX5BTohFr";
const token = String(first?.relationships?.base_token?.data?.id || "solana_2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM").replace(/^solana_/, "");
const cgId = tp?.included?.find((x: any) => x.id === `solana_${token}`)?.attributes?.coingecko_coin_id || "solana";
await cg("pool", { address: pool }, { include: "base_token,quote_token,dex" }, "pool");
await cg("poolOhlcv", { address: pool, timeframe: "hour" }, { limit: 48, currency: "usd" }, "ohlcv-hour");
await cg("poolTrades", { address: pool }, {}, "trades");
await cg("tokenInfo", { address: token }, {}, "token-info");
await cg("tokenPools", { address: token }, { include: "base_token,quote_token,dex", page: 1 }, "token-pools");
await cg("tokensMulti", { addresses: `${token},So11111111111111111111111111111111111111112` }, {}, "tokens-multi");
await cg("tokenPrice", { addresses: `${token},So11111111111111111111111111111111111111112` }, {}, "token-price");
await cg("marketChart", { id: cgId }, { vs_currency: "usd", days: 30 }, "market-chart");
await cg("topHolders", { address: token }, {});

const R = process.env.SOLANA_RPC_URL || DEFAULT_RPC;
await rpc(R, "getSlot", [{ commitment: "confirmed" }]);
await rpc(R, "getAccountInfo", [token, { encoding: "jsonParsed", commitment: "confirmed" }], "rpc-mint");
const sigs = await rpc(R, "getSignaturesForAddress", [pool, { limit: 50, commitment: "confirmed" }], "rpc-signatures");
if (sigs?.[0]) await rpc(R, "getTransaction", [sigs.find((s: any) => !s.err)?.signature || sigs[0].signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }], "rpc-transaction");
await rpc(R, "getTokenLargestAccounts", [token, { commitment: "confirmed" }]);
await rpc(R, "getTokenAccountsByOwner", ["vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg", { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" }, { encoding: "jsonParsed" }], "rpc-token-accounts");
const memoSigs = await rpc(DEVNET_RPC, "getSignaturesForAddress", [MEMO_PROGRAM, { limit: 5 }]);
if (memoSigs?.[0]) await rpc(DEVNET_RPC, "getTransaction", [memoSigs.find((s: any) => !s.err)?.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }], "rpc-devnet-memo");

fs.writeFileSync(path.join(out, "SUMMARY.json"), JSON.stringify({ capturedAt: new Date().toISOString(), mode, keyConfigured: Boolean(cfg.apiKey), samplePool: pool, sampleToken: token, calls: summary }, null, 2));
console.log(`\nwrote ${out}`);
