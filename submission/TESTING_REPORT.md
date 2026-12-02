# Testing report (2 Dec 2026, WIB)

## Summary
| Suite | Result | Where |
|---|---|---|
| Unit and mocked-route tests (vitest) | **60/60 PASS** | `npm test`, `tests/*.test.ts`. Fixtures are real recorded API responses. |
| TypeScript typecheck | PASS | `npm run typecheck` |
| Secret scan | PASS (137 files, no credentials) | `npm run security:scan` |
| Playwright e2e, local production build (desktop 1440×900 and Android Pixel 7) | **18/18 PASS** | `npm run test:e2e` |
| Playwright e2e against the live site https://gio-longtail-intelligence.vercel.app | **18/18 PASS** (2.3 min) | `test-logs/e2e-live-2026-12-02.log` |
| Live smoke test against production (real CoinGecko and Solana) | **7/7 PASS** | `test-logs/live-smoke-2026-12-02.txt` |
| GitHub Actions CI (typecheck, test, scan, build) | PASS | Actions tab |
| Scheduled agent workflow (workflow_dispatch run) | PASS. It committed ledger seq 1 (`agent: scheduled scan 2026-12-02T15:03Z`), and the chain verified. | Actions tab, `data/ledger.jsonl` |
| Real API proof capture (keyless) | 14 CoinGecko/GT calls and 8 Solana RPC calls recorded | `api-proof/keyless-2026-12-02T14-50-22Z/` |

## By requirement
| Requirement | Status | Evidence |
|---|---|---|
| Backend endpoints (radar, research, wallet, track, ledger, anchor, health) | PASS | routes.test.ts, live smoke |
| Frontend (all 7 screens) | PASS | e2e, desktop and Android, local and live |
| CoinGecko integration (keyless, live) | PASS | api-proof, live smoke, /health |
| CoinGecko pro and demo modes (host, header, key never in URL) | PASS (mocked) / **NOT TESTED live**, because no key | client.test.ts |
| `top_holders` (Analyst only) | **NOT TESTED** (needs a key) | — |
| Solana RPC reads (mint, signatures, tx decode, holdings, slot) | PASS (live and mocked) | solana.test.ts, api-proof, e2e |
| `getTokenLargestAccounts` | **FAIL on public RPC (429, always)**. Handled as missing data. With a dedicated RPC: NOT TESTED. | api-proof/19 |
| Wallet connect (Wallet Standard) | PASS with a mocked Wallet Standard wallet | e2e "wallet: Wallet Standard connect" |
| Real Phantom extension connect | **NOT TESTED** | — |
| Devnet memo transaction building and wallet sign request (chain `solana:devnet`, memo contains the report hash) | PASS (mock wallet) | e2e "devnet anchor" |
| Devnet memo verification of a real devnet tx | PASS | solana.test.ts, `/api/anchor` |
| A real signed devnet anchor by a user wallet | **NOT TESTED**. It needs devnet SOL, and the RPC faucet returns 410. | — |
| Invalid API key → detected, keyless fallback, key never leaked | PASS | client.test.ts, routes.test.ts |
| Rate limits (429, Retry-After, backoff, give-up) | PASS (mocked); real GT 429s seen and recovered from in live runs | client.test.ts |
| Persistent 429 → labelled snapshot | PASS | routes.test.ts |
| Missing data stays null, unknown risk scored 0.5 | PASS | parse.test.ts, engine.test.ts |
| Append-only ledger (edits break the chain; SQLite blocks UPDATE and DELETE) | PASS | ledger.test.ts |
| Honest grading (useful, false positive, missed, unresolved, pending, not checked) | PASS (unit). **Live graded results: not yet available.** All 2 Dec calls are still pending. | ledger.test.ts, /track |
| Security: input validation, path injection, security headers, no secrets in HTML or API | PASS | e2e "security", client.test.ts |
| Mobile responsiveness (no horizontal overflow) | PASS (Pixel 7) | e2e |
| Optional LLM summaries | **NOT IMPLEMENTED** (deterministic agent only) | — |
| Demo video served (video/mp4, 17.9 MB) | PASS | live smoke |
