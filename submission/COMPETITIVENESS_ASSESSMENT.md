# Honest competitiveness assessment (2 Dec 2026)

## Strengths
- It is a complete, working product rather than a dashboard: an autonomous pipeline, an evidence-labelled research report, wallet exit risk, a public append-only track record, and an API health page.
- CoinGecko usage is deep and purposeful: 15 endpoints, the on-chain API at the centre, and an attention-gap signal that comes from CoinGecko's own search trends.
- Solana checks change outcomes (critical flags, the confidence cross-check), so the integration is not decorative.
- Reliability engineering judges can check: it runs keyless, uses snapshot fallback, retries, caching and pacing, and has 78 automated tests and CI.
- The track record shows misses and false positives honestly. That is rare, and it fits the track's "grounded in data" lens.

## First real track-record numbers (3 Dec, 6 h horizon, 14 flagged calls)
The hit rate is 7.1% and the false-positive rate is 85.7%: 12 of 14 flagged calls fell 15% or more, or lost their liquidity. The median flagged return is −23.1%.
- This is a small, early sample from a single market day, in a segment where most new tokens fall.
- It says the momentum flags are not predictive yet. The radar is better at warning (critical flags, exit risk) than at picking winners.
- We publish it unchanged. Judges who value honesty and grounding may credit this, but it weakens a "finds opportunities" pitch.

## Weaknesses and risks
- **The track record is still thin.** On 2 Dec only 2 to 3 scans exist and nothing is graded yet. By the 15 Dec deadline the cron should have about 100 scans with graded 6 h and 24 h results. Those results may be unflattering, and we will publish them anyway.
- **No LLM narrative.** Text is template-generated from deterministic rules. That is safe from hallucination but less "AI-feeling" than chat agents, and some judges may expect an LLM. An optional LLM summary is not implemented.
- **Keyless mode is slow and rate-limited.** A cold scan takes about 40–60 s. With the Analyst key it would be faster and include `top_holders`, but the key needs the user to claim it.
- **Real Phantom signing is untested,** and so is the devnet anchor with a real wallet. Only a mocked Wallet Standard wallet was tested.
- **Holder concentration** depends on CoinGecko top-10 data, because the public RPC rate-limits `getTokenLargestAccounts`.
- **The voiceover is synthetic TTS.** A human voice usually lands better with judges.
- **Competition is crowded.** "AI agent for Solana tokens" will be a popular theme. Differentiation rests on the verifiable track record and the on-chain verification.

## Realistic outlook
It is competitive for a top-5 place in AI Agents if the track record fills with real graded data and the submission tells that story clearly. First place is possible but not likely without:
1. the Analyst key running in production, which adds faster scans and top_holders
2. a populated, honest track record
3. a short human-voiced demo, optionally re-recorded near the deadline using the latest graded results

We do not promise placement.
