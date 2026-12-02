import { describe, expect, it, vi } from "vitest";
import { getMintInfo, getActivity, getWalletHoldings, readDevnetMemo, labelTransactions, isSolanaAddress, rpc, RpcError, redactRpcUrl, DEVNET_RPC } from "@/lib/solana/rpc";
import { base58 } from "@/components/wallet";
import { fx, mockUpstream } from "./helpers";

const cfg = (f: any) => ({ url: "https://api.mainnet-beta.solana.com", timeoutMs: 2000, fetchImpl: f, sleep: async () => {} });

describe("Solana RPC (real recorded responses)", () => {
  it("reads mint info incl. Token-2022 extensions", async () => {
    const m = (await getMintInfo(cfg(mockUpstream()), "2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM"))!;
    expect(m.decimals).toBe(6);
    expect(["spl-token", "spl-token-2022"]).toContain(m.program);
    expect(m.supply).toBeGreaterThan(0);
    expect(m).toHaveProperty("mintAuthority");
  });
  it("summarises signature activity", async () => {
    const a = await getActivity(cfg(mockUpstream()), "Fe7bpDYCs74GqiCUF14HwgUMToPKV1d9mDYVX5BTohFr", 50);
    expect(a.sampled).toBeGreaterThan(0);
    expect(a.perMinute === null || a.perMinute > 0).toBe(true);
  });
  it("decodes a real v1 transaction and labels DEX programs", async () => {
    const sig = fx("rpc-signatures")[0].signature;
    const t = await labelTransactions(cfg(mockUpstream()), [sig]);
    expect(t.length).toBe(1);
    expect(t[0].programs.length).toBeGreaterThan(0);
  });
  it("reads wallet holdings across both token programs and merges duplicates", async () => {
    const h = await getWalletHoldings(cfg(mockUpstream()), "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg");
    expect(h.sol).toBe(2.5);
    const mints = h.tokens.map((t) => t.mint);
    expect(new Set(mints).size).toBe(mints.length);
  });
  it("reads a real devnet memo transaction", async () => {
    const f = mockUpstream();
    const sig = "5".repeat(88);
    const r = await readDevnetMemo(cfg(f), sig);
    expect(r.found).toBe(true);
    expect(f.mock.calls.some((c: any[]) => String(c[0]) === DEVNET_RPC)).toBe(true);
  });
  it("429 → typed rate-limit error after one retry", async () => {
    const f = mockUpstream({ rpc: "429" });
    await expect(rpc(cfg(f), "getSlot", [], 0)).rejects.toMatchObject({ kind: "rate-limit" });
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("network failure → typed error", async () => {
    await expect(rpc(cfg(vi.fn().mockRejectedValue(new TypeError("x"))), "getHealth", [], 0)).rejects.toBeInstanceOf(RpcError);
  });
  it("validates addresses and never echoes RPC API keys", async () => {
    expect(isSolanaAddress("vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg")).toBe(true);
    expect(isSolanaAddress("0xabc")).toBe(false);
    expect(isSolanaAddress("vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPT0")).toBe(false);
    await expect(getMintInfo(cfg(mockUpstream()), "bad")).rejects.toMatchObject({ kind: "bad-request" });
    expect(redactRpcUrl("https://mainnet.helius-rpc.com/?api-key=SECRET")).not.toContain("SECRET");
  });
  it("base58 encodes signatures like Solana", () => {
    expect(base58(new Uint8Array([0, 0, 1]))).toBe("112");
    expect(base58(new Uint8Array(32))).toBe("11111111111111111111111111111111");
  });
});
