/** Read-only Solana JSON-RPC (mainnet-beta by default). No keys, no signing, no funds. */
export const DEFAULT_RPC = "https://api.mainnet-beta.solana.com";
export const DEVNET_RPC = "https://api.devnet.solana.com";
export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const MEMO_PROGRAM = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

/** Well-known Solana DEX / aggregator program IDs used to label transactions. */
export const DEX_PROGRAMS: Record<string, string> = {
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: "Jupiter v6",
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": "Raydium AMM v4",
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: "Raydium CLMM",
  CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C: "Raydium CPMM",
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: "Orca Whirlpool",
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: "Meteora DLMM",
  "Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB": "Meteora Pools",
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P": "Pump.fun",
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: "PumpSwap",
};

export class RpcError extends Error {
  constructor(public kind: "rate-limit" | "timeout" | "network" | "rpc" | "bad-request", message: string) { super(message); this.name = "RpcError"; }
}

export interface RpcConfig { url: string; timeoutMs: number; fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void> }
export function rpcConfigFromEnv(env: Record<string, string | undefined> = process.env): RpcConfig {
  return { url: (env.SOLANA_RPC_URL || DEFAULT_RPC).trim(), timeoutMs: 9000 };
}
/** Hide any API key embedded in a custom RPC URL (e.g. ?api-key=...) before showing it. */
export function redactRpcUrl(u: string) { try { const x = new URL(u); return `${x.protocol}//${x.host}${x.search ? "/?<redacted>" : x.pathname === "/" ? "" : "/<redacted-path>"}`; } catch { return "<invalid>"; } }

const RPC_LOG: { at: string; method: string; ok: boolean; ms: number; note?: string }[] = [];
export function rpcLog() { return [...RPC_LOG].reverse(); }
const rlog = (r: (typeof RPC_LOG)[number]) => { RPC_LOG.push(r); if (RPC_LOG.length > 60) RPC_LOG.shift(); };
const cache = new Map<string, { at: number; v: any }>();

export async function rpc<T = any>(cfg: RpcConfig, method: string, params: unknown[], ttlMs = 30_000): Promise<T> {
  const key = `${cfg.url}|${method}|${JSON.stringify(params)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.v;
  const f = cfg.fetchImpl || fetch;
  const sleep = cfg.sleep || ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let last: RpcError | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const started = Date.now();
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), cfg.timeoutMs);
    try {
      const res = await f(cfg.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: ctl.signal, cache: "no-store" });
      const j: any = await res.json().catch(() => null);
      if (res.status === 429 || j?.error?.code === 429) {
        last = new RpcError("rate-limit", `${method}: RPC rate limit (429)`);
        rlog({ at: new Date().toISOString(), method, ok: false, ms: Date.now() - started, note: "429" });
        if (attempt === 0) { await sleep(1200); continue; }
        throw last;
      }
      if (j?.error) { rlog({ at: new Date().toISOString(), method, ok: false, ms: Date.now() - started, note: String(j.error.message).slice(0, 80) }); throw new RpcError("rpc", `${method}: ${String(j.error.message).slice(0, 160)}`); }
      if (!res.ok || !j) throw new RpcError("rpc", `${method}: HTTP ${res.status}`);
      rlog({ at: new Date().toISOString(), method, ok: true, ms: Date.now() - started });
      cache.set(key, { at: Date.now(), v: j.result });
      return j.result as T;
    } catch (e: any) {
      if (e instanceof RpcError) throw e;
      last = new RpcError(e?.name === "AbortError" ? "timeout" : "network", `${method}: ${e?.name === "AbortError" ? "timeout" : "network error"}`);
      rlog({ at: new Date().toISOString(), method, ok: false, ms: Date.now() - started, note: last.kind });
      if (attempt === 0) { await sleep(800); continue; }
      throw last;
    } finally { clearTimeout(timer); }
  }
  throw last || new RpcError("rpc", "unknown");
}

const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export function isSolanaAddress(s: unknown): s is string { return typeof s === "string" && B58.test(s); }

export interface MintInfo {
  mint: string; program: "spl-token" | "spl-token-2022" | "unknown"; decimals: number | null; supply: number | null;
  mintAuthority: string | null; freezeAuthority: string | null; extensions: string[]; riskyExtensions: string[]; slot: number | null;
}
const RISKY_EXT = new Set(["permanentDelegate", "transferHook", "transferFeeConfig", "nonTransferable", "defaultAccountState", "pausableConfig"]);

export async function getMintInfo(cfg: RpcConfig, mint: string): Promise<MintInfo | null> {
  if (!isSolanaAddress(mint)) throw new RpcError("bad-request", "invalid mint address");
  const r: any = await rpc(cfg, "getAccountInfo", [mint, { encoding: "jsonParsed", commitment: "confirmed" }], 300_000);
  const v = r?.value;
  if (!v) return null;
  const parsed = v.data?.parsed;
  if (parsed?.type !== "mint") return null;
  const info = parsed.info || {};
  const exts: string[] = Array.isArray(info.extensions) ? info.extensions.map((e: any) => String(e?.extension || "")).filter(Boolean) : [];
  const decimals = typeof info.decimals === "number" ? info.decimals : null;
  return {
    mint, program: v.data?.program === "spl-token-2022" ? "spl-token-2022" : v.data?.program === "spl-token" ? "spl-token" : "unknown",
    decimals, supply: info.supply !== undefined && decimals !== null ? Number(info.supply) / 10 ** decimals : null,
    mintAuthority: info.mintAuthority ?? null, freezeAuthority: info.freezeAuthority ?? null,
    extensions: exts, riskyExtensions: exts.filter((e) => RISKY_EXT.has(e)), slot: r?.context?.slot ?? null,
  };
}

export async function getLargestAccounts(cfg: RpcConfig, mint: string, supply: number | null): Promise<{ top10Pct: number | null; top1Pct: number | null; accounts: { address: string; amount: number }[] }> {
  const r: any = await rpc(cfg, "getTokenLargestAccounts", [mint, { commitment: "confirmed" }], 600_000);
  const accounts = (r?.value || []).map((a: any) => ({ address: a.address, amount: Number(a.uiAmount ?? 0) }));
  if (!supply) return { top10Pct: null, top1Pct: null, accounts };
  const top10 = accounts.slice(0, 10).reduce((s: number, a: any) => s + a.amount, 0);
  return { top10Pct: (top10 / supply) * 100, top1Pct: accounts[0] ? (accounts[0].amount / supply) * 100 : null, accounts };
}

export interface ActivitySummary { address: string; sampled: number; spanMinutes: number | null; perMinute: number | null; failedPct: number | null; newestAt: string | null; oldestAt: string | null; signatures: { sig: string; at: string | null; err: boolean }[] }
export async function getActivity(cfg: RpcConfig, address: string, limit = 100): Promise<ActivitySummary> {
  if (!isSolanaAddress(address)) throw new RpcError("bad-request", "invalid address");
  const sigs: any[] = (await rpc(cfg, "getSignaturesForAddress", [address, { limit: Math.min(1000, Math.max(1, limit)), commitment: "confirmed" }], 20_000)) || [];
  const times = sigs.map((s) => s.blockTime).filter((t: any) => typeof t === "number") as number[];
  const span = times.length > 1 ? (Math.max(...times) - Math.min(...times)) / 60 : null;
  return {
    address, sampled: sigs.length, spanMinutes: span,
    perMinute: span && span > 0 ? sigs.length / span : null,
    failedPct: sigs.length ? (sigs.filter((s) => s.err).length / sigs.length) * 100 : null,
    newestAt: times.length ? new Date(Math.max(...times) * 1000).toISOString() : null,
    oldestAt: times.length ? new Date(Math.min(...times) * 1000).toISOString() : null,
    signatures: sigs.slice(0, 15).map((s) => ({ sig: s.signature, at: s.blockTime ? new Date(s.blockTime * 1000).toISOString() : null, err: Boolean(s.err) })),
  };
}

/** Fetch a few parsed transactions and label which known DEX programs they touched. */
export async function labelTransactions(cfg: RpcConfig, sigs: string[]): Promise<{ sig: string; programs: string[]; dex: string[]; feeSol: number | null; ok: boolean }[]> {
  const out = [];
  for (const sig of sigs.slice(0, 5)) {
    try {
      const t: any = await rpc(cfg, "getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }], 3600_000);
      if (!t) continue;
      const keys: string[] = (t.transaction?.message?.accountKeys || []).map((k: any) => (typeof k === "string" ? k : k.pubkey));
      const progs = new Set<string>();
      for (const ix of t.transaction?.message?.instructions || []) if (ix.programId) progs.add(ix.programId);
      for (const inner of t.meta?.innerInstructions || []) for (const ix of inner.instructions || []) if (ix.programId) progs.add(ix.programId);
      for (const k of keys) if (DEX_PROGRAMS[k]) progs.add(k);
      const programs = [...progs];
      out.push({ sig, programs: programs.slice(0, 12), dex: programs.filter((p) => DEX_PROGRAMS[p]).map((p) => DEX_PROGRAMS[p]), feeSol: typeof t.meta?.fee === "number" ? t.meta.fee / 1e9 : null, ok: !t.meta?.err });
    } catch { /* skip one tx, keep going */ }
  }
  return out;
}

export interface Holding { mint: string; amount: number; decimals: number; program: "spl-token" | "spl-token-2022" }
export async function getWalletHoldings(cfg: RpcConfig, owner: string): Promise<{ sol: number | null; tokens: Holding[]; errors: string[] }> {
  if (!isSolanaAddress(owner)) throw new RpcError("bad-request", "invalid wallet address");
  const errors: string[] = [];
  let sol: number | null = null;
  try { const b: any = await rpc(cfg, "getBalance", [owner, { commitment: "confirmed" }], 20_000); sol = typeof b?.value === "number" ? b.value / 1e9 : null; } catch (e) { errors.push((e as Error).message); }
  const tokens: Holding[] = [];
  for (const [programId, program] of [[TOKEN_PROGRAM, "spl-token"], [TOKEN_2022_PROGRAM, "spl-token-2022"]] as const) {
    try {
      const r: any = await rpc(cfg, "getTokenAccountsByOwner", [owner, { programId }, { encoding: "jsonParsed", commitment: "confirmed" }], 20_000);
      for (const acc of r?.value || []) {
        const i = acc?.account?.data?.parsed?.info;
        const amt = Number(i?.tokenAmount?.uiAmount ?? 0);
        if (i?.mint && amt > 0) tokens.push({ mint: i.mint, amount: amt, decimals: Number(i.tokenAmount.decimals ?? 0), program });
      }
    } catch (e) { errors.push((e as Error).message); }
  }
  // merge multiple accounts of the same mint
  const merged = new Map<string, Holding>();
  for (const t of tokens) { const m = merged.get(t.mint); if (m) m.amount += t.amount; else merged.set(t.mint, { ...t }); }
  return { sol, tokens: [...merged.values()], errors };
}

/** Verify a devnet memo transaction: returns the memo text if the tx exists and carries a Memo instruction. */
export async function readDevnetMemo(cfg: RpcConfig, sig: string): Promise<{ found: boolean; memo: string | null; slot: number | null; blockTime: string | null; signer: string | null }> {
  const t: any = await rpc({ ...cfg, url: DEVNET_RPC }, "getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }], 60_000);
  if (!t) return { found: false, memo: null, slot: null, blockTime: null, signer: null };
  let memo: string | null = null;
  for (const ix of t.transaction?.message?.instructions || []) if (ix.programId === MEMO_PROGRAM || ix.program === "spl-memo") memo = typeof ix.parsed === "string" ? ix.parsed : memo;
  const k0 = t.transaction?.message?.accountKeys?.[0];
  return { found: true, memo, slot: t.slot ?? null, blockTime: t.blockTime ? new Date(t.blockTime * 1000).toISOString() : null, signer: typeof k0 === "string" ? k0 : k0?.pubkey ?? null };
}
