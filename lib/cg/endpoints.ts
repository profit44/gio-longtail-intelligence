/**
 * Every CoinGecko endpoint GIO calls. `keylessCg` = verified to answer without a key on api.coingecko.com
 * (2026-12-02 probe). `gtPath` = the same resource on the keyless GeckoTerminal public API (CoinGecko's
 * on-chain DEX API), used only in keyless mode. `minPlan` = lowest plan that serves it per our probe/docs.
 */
export type Plan = "keyless" | "demo" | "analyst";
export interface EndpointDef {
  id: string;
  path: string; // CoinGecko v3 path, ":x" placeholders
  family: "core" | "onchain";
  keylessCg: boolean;
  gtPath?: string;
  minPlan: Plan;
  ttlSec: number;
  purpose: string;
}

export const ENDPOINTS = {
  ping: { id: "ping", path: "/ping", family: "core", keylessCg: true, minPlan: "keyless", ttlSec: 30, purpose: "API health check" },
  global: { id: "global", path: "/global", family: "core", keylessCg: true, minPlan: "keyless", ttlSec: 300, purpose: "Market regime context (total mcap change)" },
  searchTrending: { id: "searchTrending", path: "/search/trending", family: "core", keylessCg: true, minPlan: "keyless", ttlSec: 300, purpose: "What CoinGecko users are searching (attention baseline: is it already noticed?)" },
  categories: { id: "categories", path: "/coins/categories", family: "core", keylessCg: true, minPlan: "keyless", ttlSec: 600, purpose: "Category rotation context" },
  coinsMarkets: { id: "coinsMarkets", path: "/coins/markets", family: "core", keylessCg: true, minPlan: "keyless", ttlSec: 180, purpose: "Solana-ecosystem long-tail universe (rank, mcap, volume, 1h/24h/7d change)" },
  marketChart: { id: "marketChart", path: "/coins/:id/market_chart", family: "core", keylessCg: true, minPlan: "keyless", ttlSec: 900, purpose: "30-day price/volume history for listed coins" },
  simplePrice: { id: "simplePrice", path: "/simple/price", family: "core", keylessCg: true, minPlan: "keyless", ttlSec: 120, purpose: "SOL/USD reference price" },
  trendingPools: { id: "trendingPools", path: "/onchain/networks/solana/trending_pools", family: "onchain", keylessCg: true, gtPath: "/networks/solana/trending_pools", minPlan: "keyless", ttlSec: 120, purpose: "Solana DEX pools gaining traction" },
  newPools: { id: "newPools", path: "/onchain/networks/solana/new_pools", family: "onchain", keylessCg: true, gtPath: "/networks/solana/new_pools", minPlan: "keyless", ttlSec: 120, purpose: "Newly created Solana pools (emerging activity)" },
  pool: { id: "pool", path: "/onchain/networks/solana/pools/:address", family: "onchain", keylessCg: false, gtPath: "/networks/solana/pools/:address", minPlan: "demo", ttlSec: 120, purpose: "Pool detail: liquidity, FDV, volume windows, buys/sells" },
  poolOhlcv: { id: "poolOhlcv", path: "/onchain/networks/solana/pools/:address/ohlcv/:timeframe", family: "onchain", keylessCg: false, gtPath: "/networks/solana/pools/:address/ohlcv/:timeframe", minPlan: "demo", ttlSec: 300, purpose: "Pool OHLCV for volatility and volume-trend analysis" },
  poolTrades: { id: "poolTrades", path: "/onchain/networks/solana/pools/:address/trades", family: "onchain", keylessCg: false, gtPath: "/networks/solana/pools/:address/trades", minPlan: "keyless", ttlSec: 120, purpose: "Recent trades: trade-size distribution, wallet repetition (wash-trading indicators)" },
  tokenPools: { id: "tokenPools", path: "/onchain/networks/solana/tokens/:address/pools", family: "onchain", keylessCg: false, gtPath: "/networks/solana/tokens/:address/pools", minPlan: "demo", ttlSec: 300, purpose: "All pools for a token: liquidity fragmentation, cross-DEX comparison" },
  tokenInfo: { id: "tokenInfo", path: "/onchain/networks/solana/tokens/:address/info", family: "onchain", keylessCg: false, gtPath: "/networks/solana/tokens/:address/info", minPlan: "demo", ttlSec: 3600, purpose: "Token metadata, GT score, socials, mint/freeze authority flags" },
  tokenPrice: { id: "tokenPrice", path: "/onchain/simple/networks/solana/token_price/:addresses", family: "onchain", keylessCg: false, gtPath: "/simple/networks/solana/token_price/:addresses", minPlan: "demo", ttlSec: 60, purpose: "Batch prices for wallet holdings and track-record evaluation" },
  tokensMulti: { id: "tokensMulti", path: "/onchain/networks/solana/tokens/multi/:addresses", family: "onchain", keylessCg: false, gtPath: "/networks/solana/tokens/multi/:addresses", minPlan: "demo", ttlSec: 120, purpose: "Batch token data (price, FDV, total liquidity, 24h volume) for wallet exit-risk and track-record grading" },
  topHolders: { id: "topHolders", path: "/onchain/networks/solana/tokens/:address/top_holders", family: "onchain", keylessCg: false, minPlan: "analyst", ttlSec: 1800, purpose: "Holder concentration (paid plans only)" },
} as const satisfies Record<string, EndpointDef>;

export type EndpointId = keyof typeof ENDPOINTS;
