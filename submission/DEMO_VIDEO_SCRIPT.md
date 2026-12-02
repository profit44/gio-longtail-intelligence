# Demo video script (as recorded)

- **File:** `public/GIO_LONGTAIL_DEMO.mp4`, 1920×1080, H.264/AAC, 2:54 (173.6 s)
- **Hosted at:** https://gio-longtail-intelligence.vercel.app/GIO_LONGTAIL_DEMO.mp4 and as a GitHub release v1.0.0 asset
- **Subtitles:** burned in, plus `GIO_LONGTAIL_DEMO.srt`
- **Recording:** captured with Playwright from the live production app on 2 Dec 2026 between 22:00 and 22:10 WIB (15:00–15:10 UTC), in keyless mode with real data. Nothing is mocked.
- **Voice:** English, synthetic (Piper TTS).
- **Pipeline:** `/workspace/gio-longtail-video` (`record.mjs` → `build.py`).

0:00 – title card (3 s).

| Start | On screen | Voiceover |
|---|---|---|
| 0:03 | Radar (live) | Long-tail Solana tokens move long before anyone writes about them. Most screeners just show a list of pumps. GIO Longtail Intelligence is an autonomous research agent. It finds early on-chain activity with the CoinGecko API, checks it against Solana itself, and shows its evidence and its track record. |
| 0:21 | Radar: agent pipeline, cards | The Radar is the agent's latest scan. It runs ten logged steps: discovery from CoinGecko's on-chain trending and new pools, market context, validation, then a deep dive on the strongest candidates. Every card answers the same questions: what is happening, why it matters, what changed, the evidence, the risks, and what data is missing. |
| 0:43 | Radar: card claims scroll | Each claim is labelled as fact, estimate or opinion. Scores are deterministic. Opportunity comes from volume acceleration, buyer breadth, liquidity depth and momentum. Risk comes from liquidity, wash trading signals, volatility, holder concentration and token security. A token with mint authority, freeze authority or thin liquidity can never be rated research grade. |
| 1:06 | Discovery table, sort by risk | Discovery lists every pool the agent screened, including the ones it rejected, sortable by opportunity, risk and confidence. |
| 1:15 | Research report: BRUH/SOL pool (chart, on-chain section) | A research report pulls hourly and daily OHLCV, recent trades, the token's pools across DEXes and its security data. Then it goes on-chain. It reads the mint account directly from a Solana RPC, including Token 2022 extensions, and counts the pool's recent signatures to cross-check CoinGecko's trade count. If the two disagree, confidence drops. |
| 1:37 | Research: devnet anchor panel | The evidence behind each report is hashed with SHA 256. A connected wallet can anchor that hash in a memo transaction on devnet. It is devnet only, signed by the user, and never touches mainnet funds. |
| 1:51 | Wallet: public example wallet pasted, holdings and exit risk | Wallet mode reads any wallet's SPL token holdings from Solana, prices them with CoinGecko, and measures exit risk: the position as a share of pool liquidity. Phantom and other Wallet Standard wallets connect read only. |
| 2:05 | Track record: ledger chain, grading | Autonomy you can check. A scheduled GitHub Actions agent scans every three hours and appends each scan to a hash-chained public ledger. As scans age, the track record grades past calls against CoinGecko prices, and it reports false positives and misses, not just wins. |
| 2:22 | API health: endpoint table | API health shows every endpoint, its plan tier, calls, latency and failures. Without a key, the app runs on CoinGecko's keyless API and falls back to GeckoTerminal. With the hackathon Analyst key, it switches to the Pro API. |
| 2:38 | Android (Pixel 7) radar | And it works on Android. |
| 2:41 | Closing card | GIO Longtail Intelligence. Discover what the market has not noticed yet. Data by CoinGecko API, built on Solana for the Long Tail hackathon. Not financial advice. |
