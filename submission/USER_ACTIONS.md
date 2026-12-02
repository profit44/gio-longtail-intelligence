# What you must do manually

All times are WIB (UTC+7).

1. **Claim the free CoinGecko Analyst key by 13 Dec 06:59 WIB (12 Dec 23:59 UTC).**
   - Use https://tally.so/r/4arjxO. It needs your Superteam Earn profile.
   - Paste the key only in secure places, never in chat:
     - Vercel → project `gio-longtail-intelligence` → Settings → Environment Variables: `COINGECKO_API_KEY` = key (Sensitive) and `COINGECKO_API_PLAN` = `pro`, for Production. Then redeploy (Deployments → ⋯ → Redeploy).
     - GitHub → profit44/gio-longtail-intelligence → Settings → Secrets and variables → Actions: `COINGECKO_API_KEY`.
   - Check that https://gio-longtail-intelligence.vercel.app/health shows `mode: pro` and no "key rejected".
2. **Upload the demo video.**
   - Download https://gio-longtail-intelligence.vercel.app/GIO_LONGTAIL_DEMO.mp4.
   - Upload it to YouTube (Unlisted is fine) or Loom, and optionally add `GIO_LONGTAIL_DEMO.srt` as captions.
   - Copy the link.
3. **Optional: test the devnet anchor with your own Phantom.**
   - In Phantom, go to Settings → Developer settings → Testnet mode and select Solana Devnet.
   - Get free devnet SOL at https://faucet.solana.com.
   - Open a research report → Connect wallet → "Sign devnet memo" → approve. The app shows the signature and verifies the memo.
   - Only devnet is used. Never approve a mainnet transaction.
4. **Submit on Superteam Earn before 16 Dec 2026 06:59 WIB (15 Dec 23:59 UTC).**
   - Open https://superteam.fun/earn/hackathon/long-tail → AI Agents.
   - Paste the values from `SUPERTEAM_SUBMISSION.md`, plus the video link from step 2.
   - Check that the X handle is right.
5. **Optional: post on X** using the draft in `SUPERTEAM_SUBMISSION.md`. It is encouraged, not required.
6. **Optional: add a dedicated Solana RPC.** A free Helius or QuickNode key goes into `SOLANA_RPC_URL` on Vercel and in the GitHub secret `SOLANA_RPC_URL`. It enables `getTokenLargestAccounts`.
