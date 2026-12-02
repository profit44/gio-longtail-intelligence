import { cgGet, configFromEnv, type CgConfig, type CgResult } from "./cg/client";
import type { EndpointId } from "./cg/endpoints";
import * as P from "./cg/parse";
import type { SourceRef } from "./types";

export function src(r: CgResult): SourceRef { return { endpoint: r.endpoint, via: r.source, fetchedAt: r.fetchedAt, stale: r.stale || undefined }; }

export interface Fetched<T> { value: T; ref: SourceRef }
export async function get<T>(cfg: CgConfig, id: EndpointId, parse: (j: any) => T, p: Record<string, string> = {}, q: Record<string, string | number | undefined> = {}): Promise<Fetched<T>> {
  const r = await cgGet(cfg, id, p, q);
  return { value: parse(r.data), ref: src(r) };
}

export const cfg = () => configFromEnv();

export const fetchTrendingPools = (c: CgConfig) => get(c, "trendingPools", P.parsePools, {}, { include: "base_token,quote_token,dex", page: 1 });
export const fetchTrendingPools1h = (c: CgConfig) => get(c, "trendingPools", P.parsePools, {}, { include: "base_token,quote_token,dex", page: 1, duration: "1h" });
export const fetchNewPools = (c: CgConfig) => get(c, "newPools", P.parsePools, {}, { include: "base_token,quote_token,dex", page: 1 });
export const fetchPool = (c: CgConfig, address: string) => get(c, "pool", (j) => P.parsePools(j)[0] ?? null, { address }, { include: "base_token,quote_token,dex" });
export const fetchOhlcv = (c: CgConfig, address: string, timeframe: "hour" | "day" = "hour", limit = 48) => get(c, "poolOhlcv", P.parseOhlcv, { address, timeframe }, { limit, currency: "usd" });
export const fetchTrades = (c: CgConfig, address: string) => get(c, "poolTrades", P.parseTrades, { address });
export const fetchTokenInfo = (c: CgConfig, address: string) => get(c, "tokenInfo", P.parseTokenInfo, { address });
export const fetchTokenPools = (c: CgConfig, address: string) => get(c, "tokenPools", P.parsePools, { address }, { include: "base_token,quote_token,dex", page: 1 });
export const fetchTokenPrices = (c: CgConfig, addresses: string[]) => get(c, "tokenPrice", P.parseTokenPrices, { addresses: addresses.slice(0, 30).join(",") });
export const fetchTrendingSearch = (c: CgConfig) => get(c, "searchTrending", P.parseTrendingSearch);
export const fetchGlobal = (c: CgConfig) => get(c, "global", P.parseGlobal);
export const fetchSolanaMarkets = (c: CgConfig) => get(c, "coinsMarkets", P.parseMarkets, {}, { vs_currency: "usd", category: "solana-ecosystem", order: "volume_desc", per_page: 100, page: 1, price_change_percentage: "1h,24h,7d" });
export const fetchMarketChart = (c: CgConfig, id: string, days = 30) => get(c, "marketChart", P.parseMarketChart, { id }, { vs_currency: "usd", days });
export const fetchTopHolders = (c: CgConfig, address: string) => get(c, "topHolders", P.parseTopHolders, { address });
export const fetchTokensMulti = (c: CgConfig, addresses: string[]) => get(c, "tokensMulti", P.parseTokensMulti, { addresses: addresses.slice(0, 30).join(",") });
