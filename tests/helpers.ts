import fs from "node:fs";
import path from "node:path";
import { vi } from "vitest";
export const fx = (name: string) => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", `${name}.json`), "utf8"));
const J = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

/** Routes CoinGecko/GeckoTerminal GETs and Solana RPC POSTs to REAL recorded fixtures (tests/fixtures, captured by `npm run proof -- --fixtures`). */
export function mockUpstream(opts: { cg?: "ok" | "down" | "429" | "401"; rpc?: "ok" | "down" | "429"; calls?: string[] } = {}) {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    opts.calls?.push(url);
    if (url.includes("solana.com") || url.includes("rpc")) {
      if (opts.rpc === "down") throw new TypeError("fetch failed");
      if (opts.rpc === "429") return J({ jsonrpc: "2.0", id: 1, error: { code: 429, message: "Too many requests" } }, 429);
      const { method } = JSON.parse(String(init?.body || "{}"));
      const map: Record<string, unknown> = {
        getAccountInfo: fx("rpc-mint"), getSignaturesForAddress: fx("rpc-signatures"), getTransaction: url.includes("devnet") ? fx("rpc-devnet-memo") : fx("rpc-transaction"),
        getTokenAccountsByOwner: fx("rpc-token-accounts"), getBalance: { context: { slot: 1 }, value: 2_500_000_000 }, getSlot: 476600000,
      };
      if (method === "getTokenLargestAccounts") return J({ jsonrpc: "2.0", id: 1, error: { code: 429, message: "Too many requests for a specific RPC call" } }, 429);
      return J({ jsonrpc: "2.0", id: 1, result: map[method] ?? null });
    }
    if (opts.cg === "down") throw new TypeError("fetch failed");
    if (opts.cg === "429") return J({ status: { error_code: 429, error_message: "You've exceeded the Rate Limit" } }, 429);
    if (opts.cg === "401") return J({ status: { error_code: 10002, error_message: "Invalid API key" } }, 401);
    const u = new URL(url); const p = u.pathname;
    const table: [RegExp, string][] = [
      [/\/ping$/, "ping"], [/\/global$/, "global"], [/\/search\/trending$/, "search-trending"], [/\/coins\/markets$/, "coins-markets"], [/\/market_chart$/, "market-chart"],
      [/trending_pools$/, "trending-pools"], [/new_pools$/, "new-pools"], [/\/ohlcv\//, "ohlcv-hour"], [/\/trades$/, "trades"], [/\/tokens\/multi\//, "tokens-multi"],
      [/\/tokens\/[^/]+\/info$/, "token-info"], [/\/tokens\/[^/]+\/pools$/, "token-pools"], [/token_price\//, "token-price"], [/\/pools\/[^/]+$/, "pool"],
    ];
    const hit = table.find(([re]) => re.test(p));
    return hit ? J(fx(hit[1])) : J({ errors: [{ status: "404", title: "Not Found" }] }, 404);
  });
}
export const FAST_ENV = { COINGECKO_SPACING_MS: "0", COINGECKO_MAX_RETRIES: "1" };
