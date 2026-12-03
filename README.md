# GIO LONGTAIL INTELLIGENCE

**Discover what the market has not noticed yet.**

GIO Longtail Intelligence is an autonomous research agent for long-tail Solana tokens. It finds early on-chain activity through the CoinGecko API (on-chain DEX data plus core market data), checks it against Solana mainnet itself, scores it with deterministic and published rules, and shows the evidence behind every claim. It also keeps a public, hash-chained record of every scan, so its calls can be graded later, including the false positives and the misses.

- **Live app:** https://gio-longtail-intelligence.vercel.app
- **Demo video (2:54, 1080p, English voiceover and subtitles):** https://gio-longtail-intelligence.vercel.app/GIO_LONGTAIL_DEMO.mp4
- **Hackathon:** LONG TAIL — A Solana Hackathon (CoinGecko API + Superteam), AI Agents track
- **Status:** a research tool, not financial advice. It never moves funds.

![Radar](submission/screenshots/desktop-radar.png)

## What it does

| Screen | What you get |
|---|---|
| **Radar** (`/`) | The agent's latest scan: a 10-step logged pipeline, then opportunity cards. Each card answers *what was discovered, why it is interesting, what changed, evidence, risks, missing data, what to monitor next*. Every claim is labelled **FACT**, **ESTIMATE** or **OPINION** and cites its source endpoint and fetch time. |
| **Discovery** (`/discover`) | Every pool the agent screened, including rejected ones, sortable by opportunity, risk and confidence. |
| **Research report** (`/research/<pool>`) | Hourly and daily OHLCV, trades, cross-DEX pools, token security, the mint account read straight from Solana (Token-2022 extensions included), and pool signature activity used to cross-check CoinGecko's trade count. Ends in a SHA-256 report fingerprint you can optionally anchor on Solana **devnet** with your own wallet. |
| **Wallet** (`/wallet`) | Connect Phantom or any Wallet Standard wallet (read-only), or paste an address. It reads SPL holdings from Solana, prices them with CoinGecko and measures **exit risk** (position size vs. pool liquidity). |
| **Track record** (`/track`) | The public, hash-chained ledger of agent scans (written about every 3 h by a GitHub Actions agent: a self-relay chain plus backup crons and a min-interval guard), graded at 1/6/24/72 h horizons: useful, false positive, neutral, missed, unresolved, pending. |
| **API health** (`/health`) | Mode (keyless, demo or pro), CoinGecko ping, Solana slot, and per-endpoint calls, latency, failures and plan tier. |
| **Method** (`/method`) | All the score weights, flags, thresholds and grading rules. |

Every market screen shows **DATA BY COINGECKO API**, linking to coingecko.com/en/api.

## How CoinGecko API is used

CoinGecko is the agent's primary data source. It uses 15 endpoints (see [`lib/cg/endpoints.ts`](lib/cg/endpoints.ts) and [submission/API_INTEGRATION.md](submission/API_INTEGRATION.md)):

- **Discovery:** `/onchain/networks/solana/trending_pools` (24 h and `duration=1h`) and `/onchain/networks/solana/new_pools`.
- **Deep dive:**
  - `/onchain/networks/solana/pools/{pool}`
  - `/pools/{pool}/ohlcv/{hour|day}`
  - `/pools/{pool}/trades`
  - `/tokens/{token}/info`: holders, top-10 share, mint and freeze authority, honeypot flag, GT score
  - `/tokens/{token}/pools`: liquidity fragmentation across DEXes
- **Attention gap and context:** `/search/trending` (is the token already being noticed?), `/coins/markets?category=solana-ecosystem` (listed long-tail movers), `/global` (market regime) and `/coins/{id}/market_chart`.
- **Wallet and track-record pricing:** `/onchain/networks/solana/tokens/multi/{addresses}` (batches of 30) and `/onchain/simple/networks/solana/token_price/{addresses}`.
- **Paid tier:** `/onchain/networks/solana/tokens/{token}/top_holders` is used when an Analyst key is set.

**Modes:**
- With `COINGECKO_API_KEY` (the free hackathon Analyst key), the app calls `pro-api.coingecko.com` with the `x-cg-pro-api-key` header.
- A Demo key uses `api.coingecko.com` with `x-cg-demo-api-key`.
- With no key, it runs on CoinGecko's keyless public API. On-chain endpoints that are not public there fall back to GeckoTerminal's public API, CoinGecko's own on-chain DEX API.

**Client behaviour:**
- Retries with Retry-After and backoff on 429, 5xx and timeouts.
- Detects an invalid key and degrades to keyless.
- Paces requests per host, uses a TTL cache and dedupes concurrent calls.
- Falls back to labelled stale data.
- Never puts the key in a URL, log or response.

## How Solana is used

- **Read-only mainnet RPC (`lib/solana/rpc.ts`):**
  - `getAccountInfo` (jsonParsed mint: mint and freeze authority, supply, Token-2022 extensions such as permanent delegate, transfer hook, transfer fee and pausable)
  - `getSignaturesForAddress` (pool activity, used to cross-check CoinGecko trade counts)
  - `getTransaction` (v1 transactions decoded, DEX programs labelled: Jupiter, Raydium, Orca, Meteora, Pump.fun, PumpSwap)
  - `getTokenAccountsByOwner` for both token programs (wallet holdings)
  - `getTokenLargestAccounts` (concentration, when a dedicated RPC is set)
  - `getSlot` (health)
- **Wallet Standard / Phantom connect:** read-only. It is used to analyse the connected wallet's holdings.
- **Optional devnet anchor:** builds a Memo-program transaction `GIO-LONGTAIL v1 report <sha256>` for `solana:devnet`. The user signs it in their own wallet, and `/api/anchor` verifies it on devnet. It never uses mainnet and never transfers funds.

## Run it locally

Requirements: Node 20 or newer. On Node 22.13+ or 24 the local ledger uses the built-in `node:sqlite`, with triggers that block UPDATE and DELETE. Older Node versions fall back to an append-only JSONL file. Both are hash-chained.

```bash
git clone https://github.com/profit44/gio-longtail-intelligence && cd gio-longtail-intelligence
npm ci
cp .env.example .env.local      # optional: add COINGECKO_API_KEY (Analyst key -> COINGECKO_API_PLAN=pro)
npm run dev                     # http://localhost:3000. Works keyless; no key needed.
```

Other commands:
- `npm test`: 60 unit and route tests with mocked upstreams
- `npm run test:e2e`: 18 Playwright tests on desktop and Android, against `E2E_BASE_URL`
- `npm run agent:run`: one autonomous scan, appended to the ledger
- `npm run proof`: records real API calls to `submission/api-proof/`
- `npm run smoke [url]`: live smoke test
- `npm run security:scan`

## Architecture

The architecture is described in [submission/ARCHITECTURE.md](submission/ARCHITECTURE.md). It has five parts:
- a CoinGecko client with modes, retry and cache
- a Solana RPC client
- a deterministic engine with features, scoring and verdicts
- the agent pipeline (radar, research, wallet, tracking)
- an append-only ledger: JSONL, or SQLite with triggers that block UPDATE and DELETE

The Next.js 15 App Router UI serves the latest snapshot instantly and refreshes it in the background.

## Built during the hackathon

Everything in this repository was written from 1 December 2026, during the LONG TAIL build window. The first commit is on 2 Dec 2026, and the git history is public. Patterns such as caching, claim labelling and the test layout were reused from the author's earlier projects. All code here is new.

## Honest limits

- The track record only grades discoveries once they are older than the chosen horizon. On 2 Dec 2026 most calls are still **PENDING**.
- The public Solana RPC rate-limits `getTokenLargestAccounts`. Holder concentration then comes from CoinGecko token info (top-10 share).
- Signing the devnet anchor with a real Phantom wallet is **NOT TESTED** by us. It is tested with a mocked Wallet Standard wallet.
- With no key, the app depends on public rate limits, and a cold scan takes about 40–60 s. The UI shows the last agent snapshot meanwhile, clearly labelled.

Attribution: market and on-chain data by [CoinGecko API](https://www.coingecko.com/en/api). Not financial advice.
