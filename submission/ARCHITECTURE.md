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
- **Critical flags:** live mint authority, live freeze authority, risky Token-2022 extension, honeypot, liquidity under $20K.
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

## Serving model
`/api/radar` returns a live scan up to 5 minutes old, or the agent snapshot instantly while it refreshes in the background (`after()`). The UI polls while refreshing and labels the source. `?wait=1` blocks, and `?fresh=1` forces a scan (rate-limited per IP).
