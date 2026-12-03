# Install and run

```bash
git clone https://github.com/profit44/gio-longtail-intelligence
cd gio-longtail-intelligence
npm ci
cp .env.example .env.local      # every variable is optional
npm run dev                     # http://localhost:3000
```

- **No key:** the app runs on CoinGecko's keyless API with GeckoTerminal fallback.
- **With the hackathon Analyst key:** set `COINGECKO_API_KEY=<key>` and `COINGECKO_API_PLAN=pro` in `.env.local`. Never commit that file; `.gitignore` excludes `.env*`. The key is looked up as `COINGECKO_API_KEY`, then `CG_API_KEY`, then `COINGECKO_APY_KEY`. The last is a tolerated alias, because the production Vercel variable has that name and Vercel can't rename Sensitive variables.
- **Production build:** `npm run build && npm start`.
- **One agent scan:** `npm run agent:run` appends to `data/ledger.jsonl` and `data/gio.db`.
- **Tests:**
  - `npm test`: unit and mocked routes
  - `npx playwright install chromium && E2E_BASE_URL=http://localhost:3000 npm run test:e2e`
  - `npm run smoke https://gio-longtail-intelligence.vercel.app`
- **Deploy to Vercel:** import the repo with the Next.js preset. Optionally add `COINGECKO_API_KEY`, `COINGECKO_API_PLAN`, `SOLANA_RPC_URL`, plus `LEDGER_URL` and `SNAPSHOT_URL` (raw GitHub URLs of `data/`).
- **Scheduled agent:** `.github/workflows/agent.yml` runs every 3 h. Add the `COINGECKO_API_KEY` repository secret to make it use the Pro API.
