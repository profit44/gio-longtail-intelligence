import { test, expect, type Page } from "@playwright/test";

// A Wallet Standard wallet injected before the app loads: it stands in for Phantom in automation.
const WALLET_ADDR = "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg";
async function injectMockWallet(page: Page) {
  await page.addInitScript((address) => {
    (window as any).__gioCalls = [];
    const account = { address, publicKey: new Uint8Array(32), chains: ["solana:mainnet", "solana:devnet"], features: ["solana:signAndSendTransaction"], label: "mock" };
    const wallet: any = {
      version: "1.0.0", name: "Mock Wallet", icon: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=", chains: ["solana:mainnet", "solana:devnet"], accounts: [],
      features: {
        "standard:connect": { version: "1.0.0", connect: async () => { wallet.accounts = [account]; return { accounts: [account] }; } },
        "standard:disconnect": { version: "1.0.0", disconnect: async () => { wallet.accounts = []; } },
        "standard:events": { version: "1.0.0", on: () => () => {} },
        "solana:signAndSendTransaction": { version: "1.0.0", supportedTransactionVersions: ["legacy", 0], signAndSendTransaction: async (...inputs: any[]) => {
          const i = inputs[0];
          (window as any).__gioCalls.push({ chain: i.chain, account: i.account.address, text: new TextDecoder().decode(i.transaction) });
          return [{ signature: new Uint8Array(64).fill(7) }];
        } },
      },
    };
    const cb = ({ register }: any) => register(wallet);
    window.addEventListener("wallet-standard:app-ready", (e: any) => cb(e.detail));
    window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: cb }));
  }, WALLET_ADDR);
}

async function noHorizontalOverflow(page: Page) {
  const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(sw).toBeLessThanOrEqual(iw + 1);
}

test("radar: live/snapshot label, attribution, cards with labelled claims, 10-step agent trace", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("attribution").first()).toHaveText(/DATA BY COINGECKO API/);
  await expect(page.getByTestId("opp-card").first()).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId("data-source")).toHaveText(/LIVE SCAN|AGENT SNAPSHOT/);
  expect(await page.getByTestId("opp-card").count()).toBeGreaterThanOrEqual(1);
  await expect(page.locator(".k-FACT").first()).toBeVisible();
  await expect(page.locator(".k-ESTIMATE").first()).toBeVisible();
  await expect(page.getByTestId("agent-steps").locator(".step")).toHaveCount(10);
  await noHorizontalOverflow(page);
});

test("discovery table sorts and links to research", async ({ page }) => {
  await page.goto("/discover");
  const rows = page.getByTestId("discovery-table").locator("tbody tr");
  await expect(rows.first()).toBeVisible({ timeout: 90_000 });
  expect(await rows.count()).toBeGreaterThan(3);
  await page.getByRole("columnheader", { name: /Risk/ }).click();
  await expect(page.getByRole("columnheader", { name: /Risk ↓/ })).toBeVisible();
  await expect(page.getByTestId("attribution").first()).toBeVisible();
});

test("research report: verdict, chart, on-chain cross-check, sources, hash", async ({ page, request }) => {
  const r = await (await request.get("/api/radar")).json();
  const pool = (r.scan.candidates.find((c: any) => c.deep) || r.scan.candidates[0]).pool.address;
  await page.goto(`/research/${pool}`);
  await expect(page.getByTestId("report-title")).toBeVisible({ timeout: 100_000 });
  await expect(page.getByTestId("verdict").first()).toBeVisible();
  await expect(page.getByTestId("onchain")).toContainText(/Mint authority|Mint account could not be read/);
  await expect(page.getByTestId("report-hash")).toHaveText(/^[0-9a-f]{64}$/);
  await expect(page.getByTestId("attribution").first()).toBeVisible();
  await noHorizontalOverflow(page);
});

test("wallet: Wallet Standard connect (mock wallet) → SPL holdings priced by CoinGecko with exit risk", async ({ page }) => {
  await injectMockWallet(page);
  await page.goto("/wallet");
  await page.getByTestId("connect-wallet").click();
  await expect(page.getByTestId("wallet-connected")).toContainText("Mock Wallet");
  await expect(page.getByTestId("wallet-report")).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId("holdings").locator("tbody tr").first()).toBeVisible();
  await noHorizontalOverflow(page);
});

test("wallet: paste-an-address path and invalid input error", async ({ page }) => {
  await page.goto("/wallet");
  await expect(page.getByTestId("wallet-picker")).toContainText(/No Solana wallet detected/);
  await page.getByTestId("wallet-input").fill("not-a-solana-address");
  await page.getByTestId("wallet-analyze").click();
  await expect(page.getByTestId("error")).toContainText(/Solana wallet address/);
});

test("devnet anchor: builds a Memo tx for solana:devnet and asks the wallet to sign (mock wallet)", async ({ page, request }) => {
  await injectMockWallet(page);
  const r = await (await request.get("/api/radar")).json();
  const pool = r.scan.candidates[0].pool.address;
  await page.goto(`/research/${pool}`);
  await expect(page.getByTestId("report-title")).toBeVisible({ timeout: 100_000 });
  const hash = (await page.getByTestId("report-hash").textContent())!.trim();
  await page.getByTestId("anchor").getByTestId("connect-wallet").click();
  await page.getByTestId("anchor-btn").click();
  await expect(page.getByTestId("anchor-sig")).toBeVisible({ timeout: 30_000 });
  const calls = await page.evaluate(() => (window as any).__gioCalls);
  expect(calls[0].chain).toBe("solana:devnet");
  expect(calls[0].text).toContain(`GIO-LONGTAIL v1 report ${hash}`);
  // the mock returns a fake signature, so devnet must NOT confirm it
  await expect(page.getByTestId("anchor-msg")).toContainText(/not confirmed/, { timeout: 40_000 });
});

test("track record: hash chain verified, grading rules shown", async ({ page }) => {
  await page.goto("/track");
  await expect(page.getByTestId("chain-status")).toContainText(/VERIFIED/, { timeout: 60_000 });
  await expect(page.getByTestId("track-summary")).toBeVisible();
});

test("API health: endpoints table and Solana slot", async ({ page }) => {
  await page.goto("/health");
  await expect(page.getByTestId("health")).toContainText(/CoinGecko \/ping/, { timeout: 30_000 });
  expect(await page.getByTestId("endpoints").locator("tbody tr").count()).toBeGreaterThanOrEqual(14);
  await expect(page.getByTestId("attribution").first()).toBeVisible();
});

test("security: no API key or token patterns in page HTML or API responses; security headers set", async ({ page, request }) => {
  const res = await page.goto("/");
  expect(res!.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res!.headers()["x-frame-options"]).toBe("DENY");
  const bodies = [await page.content(), await (await request.get("/api/health")).text(), await (await request.get("/api/radar")).text()];
  for (const b of bodies) { expect(b).not.toMatch(/CG-[A-Za-z0-9]{20,}/); expect(b).not.toMatch(/x-cg-(pro|demo)-api-key"?\s*:\s*"CG-/i); }
  expect((await request.get("/api/research?pool=../../etc")).status()).toBe(400);
  expect((await request.get("/api/anchor?sig=1&hash=2")).status()).toBe(400);
});
