/** Parsers for CoinGecko on-chain (JSON:API) and core responses. Every numeric field is nullable: missing ≠ zero. */
export const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
const addr = (id: unknown) => (typeof id === "string" && id.includes("_") ? id.slice(id.indexOf("_") + 1) : typeof id === "string" ? id : null);

export interface TxWindow { buys: number | null; sells: number | null; buyers: number | null; sellers: number | null }
export interface Pool {
  address: string;
  name: string;
  dex: string | null;
  baseToken: { address: string; symbol: string | null; name: string | null; coingeckoId: string | null; image: string | null };
  quoteToken: { address: string | null; symbol: string | null };
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  liquidityUsd: number | null;
  createdAt: string | null;
  change: Record<"m5" | "h1" | "h6" | "h24", number | null>;
  volume: Record<"m5" | "h1" | "h6" | "h24", number | null>;
  tx: Record<"m5" | "h1" | "h6" | "h24", TxWindow>;
}

const W = ["m5", "h1", "h6", "h24"] as const;

export function parsePools(json: any): Pool[] {
  const data = Array.isArray(json?.data) ? json.data : json?.data ? [json.data] : [];
  const inc = new Map<string, any>();
  for (const i of Array.isArray(json?.included) ? json.included : []) if (i?.id) inc.set(`${i.type}:${i.id}`, i.attributes || {});
  const out: Pool[] = [];
  for (const d of data) {
    const a = d?.attributes;
    if (!a || typeof a.address !== "string") continue;
    const bId = d?.relationships?.base_token?.data?.id;
    const qId = d?.relationships?.quote_token?.data?.id;
    const b = inc.get(`token:${bId}`) || {};
    const q = inc.get(`token:${qId}`) || {};
    const [bn, qn] = String(a.name || "").split(" / ");
    const tx = {} as Pool["tx"]; const change = {} as Pool["change"]; const volume = {} as Pool["volume"];
    for (const w of W) {
      const t = a.transactions?.[w] || {};
      tx[w] = { buys: num(t.buys), sells: num(t.sells), buyers: num(t.buyers), sellers: num(t.sellers) };
      change[w] = num(a.price_change_percentage?.[w]);
      volume[w] = num(a.volume_usd?.[w]);
    }
    out.push({
      address: a.address,
      name: String(a.name || a.address),
      dex: d?.relationships?.dex?.data?.id ?? null,
      baseToken: { address: addr(bId) || "", symbol: b.symbol ?? bn ?? null, name: b.name ?? null, coingeckoId: b.coingecko_coin_id ?? null, image: b.image_url && b.image_url !== "missing.png" ? b.image_url : null },
      quoteToken: { address: addr(qId), symbol: q.symbol ?? qn ?? null },
      priceUsd: num(a.base_token_price_usd),
      fdvUsd: num(a.fdv_usd),
      marketCapUsd: num(a.market_cap_usd),
      liquidityUsd: num(a.reserve_in_usd),
      createdAt: typeof a.pool_created_at === "string" ? a.pool_created_at : null,
      change, volume, tx,
    });
  }
  return out;
}

export interface Candle { t: number; o: number; h: number; l: number; c: number; v: number }
export function parseOhlcv(json: any): Candle[] {
  const list = json?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) return [];
  return list
    .map((r: any[]) => ({ t: Number(r[0]) * 1000, o: Number(r[1]), h: Number(r[2]), l: Number(r[3]), c: Number(r[4]), v: Number(r[5]) }))
    .filter((c: Candle) => [c.t, c.o, c.h, c.l, c.c, c.v].every(Number.isFinite))
    .sort((a: Candle, b: Candle) => a.t - b.t);
}

export interface Trade { at: string; kind: "buy" | "sell"; wallet: string | null; usd: number | null; tx: string; anomalous: boolean }
export function parseTrades(json: any): Trade[] {
  const data = Array.isArray(json?.data) ? json.data : [];
  return data.map((d: any) => ({
    at: d?.attributes?.block_timestamp ?? "",
    kind: d?.attributes?.kind === "sell" ? "sell" : "buy",
    wallet: d?.attributes?.tx_from_address ?? null,
    usd: num(d?.attributes?.volume_in_usd),
    tx: d?.attributes?.tx_hash ?? "",
    anomalous: Boolean(d?.attributes?.is_anomalous),
  })).filter((t: Trade) => t.tx);
}

export interface TokenInfo {
  address: string; symbol: string | null; name: string | null; coingeckoId: string | null; image: string | null;
  gtScore: number | null; gtVerified: boolean | null;
  holdersCount: number | null; top10Pct: number | null; holdersUpdated: string | null;
  mintAuthority: "yes" | "no" | "unknown"; freezeAuthority: "yes" | "no" | "unknown"; honeypot: "yes" | "no" | "unknown";
  websites: string[]; twitter: string | null; telegram: string | null; description: string | null; categories: string[];
}
const yn = (v: unknown): "yes" | "no" | "unknown" => (v === "yes" || v === true ? "yes" : v === "no" || v === false ? "no" : "unknown");
export function parseTokenInfo(json: any): TokenInfo | null {
  const a = json?.data?.attributes;
  if (!a || typeof a.address !== "string") return null;
  return {
    address: a.address, symbol: a.symbol ?? null, name: a.name ?? null, coingeckoId: a.coingecko_coin_id ?? null,
    image: a.image_url && a.image_url !== "missing.png" ? a.image_url : null,
    gtScore: num(a.gt_score), gtVerified: typeof a.gt_verified === "boolean" ? a.gt_verified : null,
    holdersCount: num(a.holders?.count), top10Pct: num(a.holders?.distribution_percentage?.top_10), holdersUpdated: a.holders?.last_updated ?? null,
    mintAuthority: yn(a.mint_authority), freezeAuthority: yn(a.freeze_authority), honeypot: yn(a.is_honeypot),
    websites: Array.isArray(a.websites) ? a.websites.filter((w: unknown) => typeof w === "string").slice(0, 3) : [],
    twitter: a.twitter_handle ?? null, telegram: a.telegram_handle ?? null,
    description: typeof a.description === "string" ? a.description.slice(0, 400) : null,
    categories: Array.isArray(a.categories) ? a.categories.slice(0, 5) : [],
  };
}

export function parseTokenPrices(json: any): Record<string, number> {
  const p = json?.data?.attributes?.token_prices;
  const out: Record<string, number> = {};
  if (p && typeof p === "object") for (const [k, v] of Object.entries(p)) { const n = num(v); if (n !== null) out[k] = n; }
  return out;
}

export interface MarketCoin { id: string; symbol: string; name: string; image: string | null; price: number | null; marketCap: number | null; rank: number | null; volume: number | null; ch1h: number | null; ch24h: number | null; ch7d: number | null; ath: number | null; athChangePct: number | null; lastUpdated: string | null }
export function parseMarkets(json: any): MarketCoin[] {
  if (!Array.isArray(json)) return [];
  return json.filter((c) => c && typeof c.id === "string").map((c) => ({
    id: c.id, symbol: String(c.symbol || "").toUpperCase(), name: c.name || c.id, image: c.image || null,
    price: num(c.current_price), marketCap: num(c.market_cap), rank: num(c.market_cap_rank), volume: num(c.total_volume),
    ch1h: num(c.price_change_percentage_1h_in_currency), ch24h: num(c.price_change_percentage_24h_in_currency ?? c.price_change_percentage_24h), ch7d: num(c.price_change_percentage_7d_in_currency),
    ath: num(c.ath), athChangePct: num(c.ath_change_percentage), lastUpdated: c.last_updated || null,
  }));
}

export function parseTrendingSearch(json: any): { coinIds: string[]; symbols: string[]; categories: string[] } {
  const coins = Array.isArray(json?.coins) ? json.coins : [];
  return {
    coinIds: coins.map((c: any) => c?.item?.id).filter(Boolean),
    symbols: coins.map((c: any) => String(c?.item?.symbol || "").toUpperCase()).filter(Boolean),
    categories: (Array.isArray(json?.categories) ? json.categories : []).map((c: any) => c?.name).filter(Boolean),
  };
}

export function parseGlobal(json: any): { mcapChange24h: number | null; totalMcapUsd: number | null; totalVolumeUsd: number | null } {
  const d = json?.data;
  return { mcapChange24h: num(d?.market_cap_change_percentage_24h_usd), totalMcapUsd: num(d?.total_market_cap?.usd), totalVolumeUsd: num(d?.total_volume?.usd) };
}

export function parseMarketChart(json: any): { t: number; price: number; volume: number | null }[] {
  const p = Array.isArray(json?.prices) ? json.prices : [];
  const v = new Map<number, number>((Array.isArray(json?.total_volumes) ? json.total_volumes : []).map((x: any[]) => [x[0], x[1]]));
  return p.filter((x: any[]) => Number.isFinite(x?.[0]) && Number.isFinite(x?.[1])).map((x: any[]) => ({ t: x[0], price: x[1], volume: v.get(x[0]) ?? null }));
}

export function parseTopHolders(json: any): { address: string; pct: number | null }[] {
  const h = json?.data?.attributes?.holders;
  if (!Array.isArray(h)) return [];
  return h.map((x: any) => ({ address: String(x.address || ""), pct: num(x.percentage) })).filter((x) => x.address);
}

export interface TokenMarket { address: string; symbol: string | null; name: string | null; image: string | null; coingeckoId: string | null; priceUsd: number | null; fdvUsd: number | null; liquidityUsd: number | null; volume24: number | null; launchpadCompleted: boolean | null }
export function parseTokensMulti(json: any): TokenMarket[] {
  const data = Array.isArray(json?.data) ? json.data : [];
  return data.map((d: any) => d?.attributes).filter((a: any) => a && typeof a.address === "string").map((a: any) => ({
    address: a.address, symbol: a.symbol ?? null, name: a.name ?? null, image: a.image_url && a.image_url !== "missing.png" ? a.image_url : null, coingeckoId: a.coingecko_coin_id ?? null,
    priceUsd: num(a.price_usd), fdvUsd: num(a.fdv_usd), liquidityUsd: num(a.total_reserve_in_usd), volume24: num(a.volume_usd?.h24),
    launchpadCompleted: typeof a.launchpad_details?.completed === "boolean" ? a.launchpad_details.completed : null,
  }));
}
