import { NextResponse } from "next/server";
import { CgError } from "./cg/client";
import { RpcError } from "./solana/rpc";

export function json(data: unknown, init: { status?: number; cache?: string } = {}) {
  return NextResponse.json(data, { status: init.status ?? 200, headers: { "Cache-Control": init.cache ?? "no-store" } });
}
export function fail(e: unknown) {
  const status = (e as any)?.status;
  if (typeof status === "number" && status >= 400 && status < 500) return json({ error: (e as Error).message }, { status });
  if (e instanceof CgError) return json({ error: e.message, kind: e.kind }, { status: e.kind === "rate-limit" ? 503 : e.kind === "not-found" ? 404 : e.kind === "bad-request" ? 400 : 502 });
  if (e instanceof RpcError) return json({ error: e.message, kind: e.kind }, { status: e.kind === "bad-request" ? 400 : 502 });
  console.error("[gio] unexpected error", e);
  return json({ error: "Internal error" }, { status: 500 });
}
/** Tiny per-instance rate limiter for expensive routes (protects our CoinGecko budget). */
const hits = new Map<string, number[]>();
export function limited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) { hits.set(key, arr); return true; }
  arr.push(now); hits.set(key, arr); return false;
}
export function clientKey(req: Request) { return (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim(); }
