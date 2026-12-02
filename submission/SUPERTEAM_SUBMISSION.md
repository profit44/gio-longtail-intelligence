# Superteam Earn submission: values ready to paste

- **Where:** https://superteam.fun/earn/hackathon/long-tail → AI Agents track → Submit
- **Deadline:** 2026-12-15 23:59:59 UTC (**16 Dec 2026, 06:59:59 WIB**)
- **Who submits:** the user, signed in to their own Superteam Earn profile. This file only prepares the values.

### 1. Public GitHub repository
```
https://github.com/profit44/gio-longtail-intelligence
```

### 2. Demo video (3 minutes or less; YouTube, Loom or X, viewable by anyone with the link)
Upload `GIO_LONGTAIL_DEMO.mp4` (2:54) to YouTube as **Unlisted** or Public, or to Loom, then paste that link here:
```
<YOUTUBE_OR_LOOM_LINK_AFTER_UPLOAD>
```
Download the file from either of these:
- https://gio-longtail-intelligence.vercel.app/GIO_LONGTAIL_DEMO.mp4
- https://github.com/profit44/gio-longtail-intelligence/releases/download/v1.0.0/GIO_LONGTAIL_DEMO.mp4

The subtitles are burned in. The `.srt` file can also be uploaded to YouTube.

Suggested YouTube title: `GIO Longtail Intelligence: autonomous long-tail Solana research agent (CoinGecko API) | LONG TAIL hackathon`

### 3. Project name and one-line pitch
```
GIO Longtail Intelligence — an autonomous agent that finds long-tail Solana tokens gaining on-chain traction before they trend, verifies them against Solana itself, and shows its evidence and a public, hash-chained track record of every call.
```

### 4. What role does CoinGecko API play?
```
CoinGecko is the agent's primary data source (15 endpoints). Discovery uses on-chain trending_pools (24h and 1h) and new_pools on Solana. Each candidate is deep-dived with pool detail, hourly/daily OHLCV, recent trades (wash-trading signals), token info (holders, top-10 share, mint/freeze authority, honeypot flag) and the token's pools across DEXes (liquidity fragmentation). /search/trending measures the "attention gap" (is the token already being noticed?), /coins/markets (solana-ecosystem) surfaces listed long-tail movers, and /global sets the market regime. tokens/multi and simple token_price price wallet holdings for exit-risk analysis and grade the agent's past calls. With the hackathon Analyst key it runs on the Pro API (x-cg-pro-api-key, plus top_holders). With no key it runs on the keyless API with an automatic GeckoTerminal fallback. Every claim cites its endpoint and fetch time, and every market screen shows "Data by CoinGecko API".
```

### 5. How does your project use Solana?
```
GIO reads Solana mainnet directly (read-only RPC) to verify what CoinGecko reports. getAccountInfo on each token mint checks mint/freeze authority and Token-2022 extensions (permanent delegate, transfer hook, transfer fee, pausable); any of these is a critical flag that blocks a "research" rating. getSignaturesForAddress on the pool gives the on-chain activity rate, which is cross-checked with CoinGecko's trade count; disagreement lowers confidence. getTransaction decodes recent swaps and labels the DEX program (Jupiter, Raydium, Orca, Meteora, Pump.fun, PumpSwap). Wallet mode connects Phantom or any Wallet Standard wallet read-only (or takes a pasted address), reads its SPL and Token-2022 holdings with getTokenAccountsByOwner, and measures exit risk as position size versus pool liquidity. Each research report has a SHA-256 evidence hash that the user can optionally anchor in a devnet Memo transaction signed in their own wallet and verified by the app. It never uses mainnet signing and never transfers funds.
```

### 6. Team members' X handles
```
@MasBayu392835
```
(This is the handle used in the user's earlier hackathon submissions. Confirm it is still correct before submitting.)

### 7. Feedback on building with CoinGecko API (optional)
```
The on-chain endpoints are excellent for long-tail discovery: trending_pools with duration=1h plus token info (mint/freeze authority, honeypot, top-10 holders) cover most of a first-pass rug check in two calls. Friction we hit: (1) keyless on-chain endpoints on api.coingecko.com answered 200 or 401 intermittently, and some keyless new_pools rows had null reserve_in_usd, so we added an automatic GeckoTerminal fallback; (2) top_holders is paid-only, so concentration in keyless mode relies on token info's top-10 share; (3) a documented, stable list of which endpoints work keyless vs Demo vs Analyst would save builders a probing pass. A batch OHLCV endpoint for several pools would cut deep-dive calls a lot.
```

### Other places the form or guide may ask for
- **Live app:** `https://gio-longtail-intelligence.vercel.app`
- **Track:** AI Agents
- **Built from 1 Dec:** yes. The first commit is on 2 Dec 2026 and the history is public.

## X post (optional; building in public is encouraged, not required)
Post only if the user wants to. Draft:
```
Built for #LongTail with @coingecko_api x @superteam

GIO Longtail Intelligence: an AI agent that finds long-tail Solana tokens before they trend, verifies them on-chain and logs every call to a public ledger.

Live: https://gio-longtail-intelligence.vercel.app
Code: https://github.com/profit44/gio-longtail-intelligence
```
(Counts as 270 characters on X, where each link counts as 23, so it fits within 280.)
