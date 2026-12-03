# Architecture

```
                 ┌────────────── GitHub Actions cron (every 3 h) ──────────────┐
                 │  npm run agent:run → radar scan → append to data/ledger.jsonl │
                 │  (hash-chained) → data/latest-scan.json → git commit          │
                 └──────────────────────────────┬───────────────────────────────┘
                                                │ raw.githubusercontent.com (LEDGER_URL / SNAPSHOT_URL)
Browser (Next.js 15 UI) ──► /api/radar ──► lib/service ──► lib/agent/pipeline (10 steps)
   Radar · Discovery         /api/research        │            ├─ lib/cg/client  ──► CoinGecko Pro/Demo/keyless (+ GeckoTerminal public fallback)
   Research · Wallet         /api/wallet          │            ├─ lib/solana/rpc ──► Solana mainnet RPC (read-only) / devnet (anchor check)
   Track · Health · Method   /api/track,/ledger   │            └─ lib/engine     ──► features → opportunity/risk/confidence → verdict
   Wallet Standard (Phantom) /api/anchor          └─ lib/store/ledger (JSONL or SQLite, append-only, hash-chained)
```

## Agent pipeline (`lib/agent/pipeline.ts`)
1. Discover: trending pools (24 h and 1 h) and new pools on Solana.
2. Context: CoinGecko trending searches, Solana-ecosystem markets, global market cap.
3. Validate: drop stables, SOL, LSTs, pools under $5K liquidity, and pools with no price or volume. Dedupe by base token.
4. Feature extraction: volume acceleration, buyer breadth, depth, momentum, attention gap, completeness.
5. Screen-score all candidates.
6. Deep-dive the top K (3 keyless, 6 with a key): token info, 48 h OHLCV, trades, Solana mint read, pool signature rate.
7. Risk: liquidity, volume reliability (wash signals), volatility, concentration, security, age, freshness.
8. Cross-check CoinGecko trades/min against Solana signatures/min.
9. Verdict (RESEARCH, HIGH-RISK MOMENTUM, WATCH or NOISE) and cards with FACT, ESTIMATE and OPINION claims.
10. Report: listed long-tail movers, sources, warnings. The scan is hashed.

## Scoring (`lib/engine/scoring.ts`, shown on /method)
- **Opportunity:** volumeAccel 25, breadth 20, depth 15, momentum 20 (with penalties for overextension and sell pressure), attentionGap 10, completeness 10. Missing inputs score 0.
- **Risk:** liquidity 20, volumeReliability 20, volatility 15, concentration 15, security 20, age 5, freshness 5. Unknown inputs score 0.5, never "safe".
- **Critical flags:** live mint authority, live freeze authority, risky Token-2022 extension, honeypot, liquidity under $20K, and (from rules v2, 3 Dec 2026) top-10 holders owning more than 60%.
- **Rules version:** `RULES_VERSION` (now `v2-2026-12-03`) is stamped on every ledger record from seq 4. It is covered by the record hash. Records 0–3 are v1 and stay unchanged.
- **Confidence:** 70 × observed-input share + 30 × cross-source agreement.
- **Verdicts:**
  - RESEARCH: opportunity ≥ 65, risk < 45, deep-dived, no critical flag
  - HIGH-RISK MOMENTUM: opportunity ≥ 65 otherwise
  - WATCH: opportunity ≥ 45
  - NOISE: everything else

## Track record (`lib/engine/tracker.ts`)
Each ledger record holds the scan's candidates with their entry price. Grading at horizon H (1, 6, 24 or 72 h) prices tokens with CoinGecko `tokens/multi`:
- flagged (RESEARCH or HIGH-RISK) and ≥ +10%: USEFUL
- flagged and ≤ −15%: FALSE POSITIVE
- unflagged and ≥ +25%: MISSED
- no price: UNRESOLVED, which counts in a worst-case false-positive rate
- younger than H: PENDING
- outside the per-request price budget: NOT CHECKED

## Agent triggers (how "every 3 h" actually happens)
GitHub's `schedule` event is best-effort, and in this repo it never fired by itself during the first 10 h. So there are three redundant triggers:
1. **Self-relay:** each run ends with a `relay` job that sleeps about 175 min, then dispatches the next run with `GITHUB_TOKEN`. `workflow_dispatch` is the one event that token may trigger. A relay dispatches only if no newer run is active, so parallel chains collapse to one.
2. **Staggered crons** (`17 */3 * * *` and `47 1-22/6 * * *` UTC) restart the chain if it breaks.
3. **Manual dispatch.**

Consistency:
- Scans are serialised by job-level concurrency.
- `MIN_INTERVAL_MIN=150` makes any trigger within 150 min of the last ledger record exit without scanning or writing.
- The commit step rebases, and a conflicting push fails rather than rewriting.

Limits:
- A relay occupies a free GitHub-hosted runner while it sleeps.
- If GitHub cancels it, the chain stops until a cron or manual run restarts it.
- There is no independent off-GitHub trigger. A Vercel cron (Hobby: at most once per day per job, ±59 min) can't append to the GitHub ledger without a GitHub token, which we don't create.

## Serving model
`/api/radar` returns a live scan up to 5 minutes old, or the agent snapshot instantly while it refreshes in the background (`after()`). The UI polls while refreshing and labels the source. `?wait=1` blocks, and `?fresh=1` forces a scan (rate-limited per IP).
