# Testing report (2 Dec 2026, WIB)

## Summary
| Suite | Result | Where |
|---|---|---|
| Unit and mocked-route tests (vitest) | **62/62 PASS** (3 Dec: +1 top_holders scoring, +1 illiquid-exit grading) | `npm test`, `tests/*.test.ts`. Fixtures are real recorded API responses. |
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
| CoinGecko Pro mode with the hackathon Analyst key | **PASS live (3 Dec)**. All 15 endpoints returned HTTP 200 on pro-api.coingecko.com, and the key never appears in proof files or logs. | api-proof/pro-2026-12-03T00-11-57Z |
| CoinGecko Demo-key mode | PASS (mocked) / NOT TESTED live (no Demo key) | client.test.ts |
| `top_holders` (Analyst only) | **PASS live (3 Dec)**. Wired into research reports: a keyed report showed top-10 = 39.6%, used in the risk score. | api-proof/pro-…/15-topHolders.json |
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

## Keyed update (3 Dec 2026, 07:10–07:30 WIB)
| Check | Result |
|---|---|
| Key type | Pro-type (Analyst hackathon key): pro-api `/ping` 200, while `api.coingecko.com` rejected it with error 10010. `/key` shows 500 RPM and 500k credits. |
| Pro API proof capture (15 endpoints) | 15/15 PASS (HTTP 200). Solana RPC 7/8 ok; getTokenLargestAccounts still 429 on the public RPC. |
| Local keyed radar scan | PASS: 22.1 s, 30 candidates, 6 deep dives, 10/10 steps ok, 31 calls all 200 |
| Local keyed research report incl. top_holders | PASS: 14.1 s, top-10 holders 39.6% |
| GitHub Actions secret `COINGECKO_API_KEY` and variable `COINGECKO_API_PLAN=pro` | Set |
| Scheduled agent workflow, keyed | PASS: run 47001227153, `mode=pro`, 30 candidates in 23.9 s, ledger seq 2 appended, chain ok |
| Vercel `COINGECKO_API_PLAN=pro` | Set |
| Vercel `COINGECKO_API_KEY` (superseded, see below) | **NOT DONE** at the time. The agent's tooling refuses to send a saved secret to Vercel by design, so the user must paste the key in the Vercel dashboard (Sensitive, Production) and redeploy. Until then, live `/health` shows `mode: keyless`. The live site still works, and it serves the keyed agent's snapshots and ledger from GitHub. |
| First real track-record grading (6 h horizon, 3 scans) | Graded 63, pending 30. A bug was found: one flagged token (BUFFETTINU) graded USEFUL at +154,717%, but its pool liquidity is now $0.015 (liquidity pulled), so the price can't be realised. **Fix:** a new ILLIQUID rule (current liquidity < $1K): a flagged call becomes a FALSE POSITIVE and its return is excluded from averages. It is published on /method and unit-tested. The ledger itself was not edited. |
| Second keyed workflow run (after the ILLIQUID fix) | PASS: run 47001952828, `mode=pro`, 34 candidates in 10.2 s, ledger seq 3, chain ok (4 records) |
| Live smoke against production after redeploy (3 Dec) | 7/7 PASS. `/health` shows `mode: keyless` (Vercel key not yet set). The radar serves the keyed GitHub-agent snapshot. `test-logs/live-smoke-2026-12-03.txt` |
| Live track record (6 h, 4 scans, 3 Dec 07:20 WIB) | 63 graded, 64 pending. Flagged 14: 1 useful, 12 false positives (7 illiquid tokens counted against us), 1 neutral. **Hit rate 7.1%, false-positive rate 85.7%**, median flagged return −23.1%. 8 misses among 49 unflagged calls. Early and small-sample, but this is published as is. |

## Live keyed production (3 Dec 2026, 07:41 WIB)
The user added the key on Vercel as `COINGECKO_APY_KEY` (Sensitive, Production). Vercel cannot rename Sensitive variables, so the app now accepts that name as a tolerated alias after `COINGECKO_API_KEY` and `CG_API_KEY`. This is unit-tested in client.test.ts (63/63 vitest PASS). Commit `7a9bfc5`, deployment `dpl_9ZW2PPfXPkDN5xVPEyHDUHsEfMsR`.

| Check | Result |
|---|---|
| Live `/health` | **PASS**: `mode: pro`, `keyConfigured: true`, `plan: pro`, `keyRejected: false`, ping ok via `coingecko-pro` (111 ms), Solana slot ok. The key is absent from the response. |
| Live keyed radar scan (`/api/radar?fresh=1&wait=1`, one call) | **PASS**: scan `3a301b55ffe3f7bc`, mode pro, 28.1 s server-side (30.3 s end to end), 29 candidates, 6 deep dives, 10/10 steps ok, no warnings. Verdicts: 3 RESEARCH, 6 HIGH-RISK MOMENTUM, 19 WATCH, 1 NOISE. |
| Live keyed research report with `top_holders` | **PASS**: CLOUD pool, mode pro, 8.2 s, top-10 holders 71.5%, largest 17.3%. Note: the verdict stayed RESEARCH. Concentration above 60% adds the maximum 15 risk points and a flag, but it is not a critical flag. This is a design choice that may be worth tightening. |
| Live smoke test (keyed) | **7/7 PASS**: `test-logs/live-smoke-keyed-2026-12-03.txt` |
| Secret check | The key value is absent from the health, radar and research responses, the smoke log and the repo |

## Rules v2 and agent backup trigger (3 Dec 2026, 08:00–08:10 WIB)
| Check | Result |
|---|---|
| Unit tests | **67/67 PASS**. New: concentration > 60% is critical and blocks RESEARCH (capped at HIGH-RISK MOMENTUM, or WATCH below 65); exactly 60% is not critical; the rules version is stamped and hash-covered; the committed v1 ledger still verifies. |
| Min-interval guard (local) | PASS: with `MIN_INTERVAL_MIN=150` and the last record 44 min old, the agent printed `guard: … skipping` and exited 0 with no scan, no API calls and no file changes |
| Keyed workflow with the new rules | PASS: run 47008163875 (forced), scan job success, ledger **seq 4 stamped `rules: v2-2026-12-03`**, mode pro, 31 candidates. The chain verifies (5 records). |
| Self-relay chain | **STARTED, not yet proven.** The relay job of run 47008163875 is sleeping and should dispatch the next run at about 11:00 WIB (04:00 UTC). Whether GitHub keeps it running through the sleep is NOT TESTED yet. |
| GitHub `schedule` self-fire | **Has not fired** (no `schedule` event in the run history up to 08:10 WIB). Kept as a backup restart only. |
| Live rules v2 (production `3f1f933`) | PASS: CLOUD pool (top-10 holders 71.5%) went from RESEARCH (07:41) to **HIGH-RISK MOMENTUM**, with critical `concentrated-holders`. /method shows `Rules version v2-2026-12-03`. |
| Live smoke test | **7/7 PASS** (`test-logs/live-smoke-rules-v2-2026-12-03.txt`), `/health` mode pro, `keyConfigured: true` |
