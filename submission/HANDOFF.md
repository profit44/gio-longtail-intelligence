# Handoff

- **Repo:** https://github.com/profit44/gio-longtail-intelligence (public). Release v1.0.0 carries the video and subtitles.
- **Live:** https://gio-longtail-intelligence.vercel.app
  - Vercel team profit44, project `gio-longtail-intelligence`, Node 24
  - Env vars: `LEDGER_URL`, `SNAPSHOT_URL`, `COINGECKO_API_PLAN=pro`, and the key as `COINGECKO_APY_KEY` (Sensitive, Production). That name is a tolerated alias the app accepts after `COINGECKO_API_KEY` and `CG_API_KEY`.
  - Pushes do **not** auto-deploy, because no Git integration is connected. Redeploy from the dashboard or via the API with gitSource. The scheduled agent's data commits reach the live site anyway, because the app reads `LEDGER_URL` and `SNAPSHOT_URL` from raw GitHub at runtime.
- **Autonomous agent:** `.github/workflows/agent.yml`, started by a self-relay chain (about every 3 h), backup crons `17 */3 * * *` and `47 1-22/6 * * *` (UTC), or manually (inputs: `relay`, `force`). A guard skips triggers within 150 min of the last record. To stop the chain, disable the workflow in the Actions tab. It commits `data/ledger.jsonl`, `data/latest-scan.json` and `data/track-summary.json`. It refuses to write if the chain is broken.
- **Video pipeline:** `/workspace/gio-longtail-video` on the build box (`record.mjs` → `build.py`; Piper TTS + ffmpeg). It is not in the repo.
- **Unfinished or open items:**
  - Claim the Analyst key and configure it (user)
  - Upload the video to YouTube or Loom (user)
  - Real Phantom and devnet anchor test (user)
  - Optional LLM narrative (not built)
  - The track record needs time to fill
  - Optionally re-record the demo near the deadline with graded results
  - Submission (user, via browser)
