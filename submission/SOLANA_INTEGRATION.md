# Solana integration

| Feature | How | Status |
|---|---|---|
| Mint security | `getAccountInfo` (jsonParsed) on the token mint: mint and freeze authority, supply, decimals, program (SPL or Token-2022), extensions. Risky extensions (permanentDelegate, transferHook, transferFeeConfig, nonTransferable, defaultAccountState, pausableConfig) and live authorities are **critical flags**, so the token can never be rated RESEARCH. | PASS (live mainnet and unit tests) |
| Pool activity cross-check | `getSignaturesForAddress` on the pool account gives the signatures/min rate and failure share. This is compared with CoinGecko's h1 trades/min, and agreement raises confidence. | PASS (live) |
| Transaction decoding | `getTransaction` (`maxSupportedTransactionVersion: 1`) on recent signatures, labelling DEX programs (Jupiter, Raydium AMM/CLMM/CPMM, Orca Whirlpool, Meteora, Pump.fun, PumpSwap) | PASS (live) |
| Holder concentration | `getTokenLargestAccounts` | Public RPC always returns 429. It is reported as missing data, and CoinGecko token info (top-10 share) is used instead. With a dedicated `SOLANA_RPC_URL` it should work: NOT TESTED. |
| Wallet holdings | `getTokenAccountsByOwner` for SPL Token and Token-2022, merged per mint, then priced with CoinGecko `tokens/multi`. Exit risk = position / pool liquidity. | PASS (live) |
| Wallet connect | `@wallet-standard/app` discovery (Phantom, Solflare, Backpack and others). `standard:connect` only, read-only. | PASS with a mocked Wallet Standard wallet (Playwright, desktop and Android). **Real Phantom: NOT TESTED** (no browser extension in the test environment). |
| Devnet report anchor | Builds a Memo-program transaction `GIO-LONGTAIL v1 report <sha256>` for `solana:devnet`, signed through `solana:signAndSendTransaction` (fallback `solana:signTransaction` + `sendRawTransaction`). `/api/anchor?sig=&hash=` then reads it back from devnet and checks the memo. | Transaction building and the wallet call: PASS (mock). Devnet memo read-back: PASS (a real devnet memo tx, unit test). **A real signed anchor: NOT TESTED.** It needs a user wallet with devnet SOL from https://faucet.solana.com, because the RPC airdrop faucet is closed (410). |
| Health | `getSlot` | PASS (live) |

Safety:
- There is no mainnet signing anywhere in the code, and no transfers.
- RPC URLs that carry API keys are redacted before display.
- Wallet addresses are validated as base58, 32 bytes.
