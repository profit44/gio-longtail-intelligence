# Judging strategy

The published criteria have no weights. They are Usefulness, CoinGecko data at work, Execution, Solana integration, and Design & demo. The track lens is "acts reliably on its own, answers grounded in data". Here is how GIO maps to each:

| Criterion | What we show | Where |
|---|---|---|
| Usefulness | A real problem: long-tail Solana tokens move before anyone covers them, and most of them are traps. GIO answers "is this worth a closer look, and what could go wrong?" with evidence, missing data and things to monitor. Wallet exit risk tells a holder whether they could actually sell. | Radar cards, Research, Wallet |
| CoinGecko data at work | 15 endpoints across core and on-chain data. Each one feeds a specific score input, and every claim cites its endpoint and fetch time. The attention gap (on-chain traction vs CoinGecko search trends) is the core idea behind "not noticed yet". | API_INTEGRATION.md, /health, claim tags |
| Execution | Runs keyless end to end from the README, with no key or signup. 60 unit and route tests plus 18 Playwright tests (desktop and Android), CI, a secret scan, a live smoke test, and a scheduled agent proven by commits. | TESTING_REPORT.md, GitHub Actions |
| Solana integration | On-chain verification changes the verdict. Mint and freeze authority or risky Token-2022 extensions are critical flags, and the signature rate cross-check sets confidence. Wallet Standard connect is included, plus an optional devnet anchor of the report hash. | SOLANA_INTEGRATION.md |
| Design & demo | Dark institutional UI, mobile layout, and a 2:54 demo recorded from the live app with real data. | Video |
| Agent lens: autonomy and grounding | A GitHub Actions cron every 3 h writes a hash-chained public ledger. The track record reports false positives and misses, and is designed so it cannot be rewritten. Deterministic rules mean no LLM hallucination in the scores. | /track, data/ledger.jsonl |

What to emphasise when submitting:
1. The track record is honest and verifiable. Few entries will have this.
2. On-chain checks override market hype: a hot token with live mint authority is never rated "RESEARCH".
3. It works for a judge with no API key.
