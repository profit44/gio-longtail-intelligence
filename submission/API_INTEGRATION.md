# CoinGecko API integration

The code is in `lib/cg/endpoints.ts` (catalogue), `lib/cg/client.ts` (transport) and `lib/cg/parse.ts` (parsers).

## Modes
| Mode | When | Host | Auth header |
|---|---|---|---|
| pro | `COINGECKO_API_KEY` set, `COINGECKO_API_PLAN=pro` (default; Analyst, Lite or Pro keys) | `https://pro-api.coingecko.com/api/v3` | `x-cg-pro-api-key` |
| demo | key set, `COINGECKO_API_PLAN=demo` | `https://api.coingecko.com/api/v3` | `x-cg-demo-api-key` |
| keyless | no key, or the key was rejected (401) | `https://api.coingecko.com/api/v3`. On-chain endpoints that are not public there fall back to `https://api.geckoterminal.com/api/v2` (GeckoTerminal, CoinGecko's on-chain DEX API). | none |

## Endpoints
"Live keyless" means it was called against the real API on 2 Dec 2026; the evidence is in `api-proof/keyless-2026-12-02T14-50-22Z/`. The pro and demo routing (host, header, key never in the URL) is covered by unit tests with mocked upstreams. It was **NOT TESTED live**, because no key was available. Claim the Analyst key (USER_ACTIONS.md) and run `npm run proof` to capture it.

| # | Endpoint | Used for | Lowest tier | Keyless route | Live keyless test |
|---|---|---|---|---|---|
| 1 | `/ping` | health | public | CoinGecko | PASS 200 |
| 2 | `/global` | market regime | public | CoinGecko | PASS 200 |
| 3 | `/search/trending` | attention gap (is the token already noticed?) | public | CoinGecko | PASS 200 |
| 4 | `/coins/markets?category=solana-ecosystem` | listed long-tail movers | public | CoinGecko | PASS 200 |
| 5 | `/coins/{id}/market_chart` | 30-day history for listed tokens | public | CoinGecko | PASS 200 |
| 6 | `/onchain/networks/solana/trending_pools` (+`duration=1h`) | discovery | public (intermittent) | CoinGecko → GT on 401 | PASS. CoinGecko returned 401 in the proof run; the automatic GT fallback served it. |
| 7 | `/onchain/networks/solana/new_pools` | discovery | public (intermittent) | CoinGecko → GT on 401 | PASS 200 |
| 8 | `/onchain/networks/solana/pools/{pool}` | pool detail | demo | GT | PASS 200 |
| 9 | `/onchain/.../pools/{pool}/ohlcv/{hour,day}` | volatility, volume trend | demo | GT | PASS 200 |
| 10 | `/onchain/.../pools/{pool}/trades` | trade sizes, wallet repetition (wash signals) | demo | GT | PASS 200 |
| 11 | `/onchain/.../tokens/{token}/info` | holders, top-10 share, mint and freeze authority, honeypot, GT score | demo | GT | PASS 200 |
| 12 | `/onchain/.../tokens/{token}/pools` | liquidity fragmentation, cross-DEX price deviation | demo | GT | PASS 200 |
| 13 | `/onchain/simple/networks/solana/token_price/{addrs}` | batch prices | demo | GT | PASS 200 |
| 14 | `/onchain/networks/solana/tokens/multi/{addrs}` | wallet exit risk, track-record grading (30 per call) | demo | GT | PASS in the app. It hit GT 429 in the proof burst, and the retry logic covers that. |
| 15 | `/onchain/networks/solana/tokens/{token}/top_holders` | holder concentration | analyst | not available | NOT TESTED (needs a key) |

The keyless probe of 2 Dec 2026 also recorded these as **PRO-only** (401 keyless): `/coins/top_gainers_losers` and `/key`. GIO does not depend on them.

## Reliability
- **Per-host pacing:** pro 150 ms, demo 2.1 s, keyless 2.6 s, GT 2.6 s.
- **Retries:** on 429, 5xx and timeouts. Retry-After is honoured; otherwise backoff is 5 s then 10 s for rate limits, and 1 s·2ⁿ for other errors.
- **Invalid key:** a 401 marks the key rejected, `/health` shows it, and the client degrades to keyless.
- **Caching:** TTL cache per endpoint and in-flight dedupe. On failure, stale data up to 6 h is served, flagged `stale`.
- **Snapshot fallback:** if CoinGecko is unreachable, the radar serves the last agent snapshot, labelled "AGENT SNAPSHOT".
- **Input safety:** path parameters are validated, so injection is impossible.
- **Key safety:** the key is never placed in URLs, logs or responses. This is checked in tests, the e2e suite and `npm run security:scan`.
- **Call budget:** a keyless radar scan makes about 25–35 CoinGecko or GT calls. A research report makes about 8.
