// node scripts/screenshots.mjs [baseUrl]  -> submission/screenshots/*.png
import { chromium, devices } from "@playwright/test";
const base = process.argv[2] || "http://localhost:3310";
const pool = process.argv[3];
const b = await chromium.launch();
const d = await b.newPage({ viewport: { width: 1440, height: 900 } });
await d.goto(base); await d.waitForSelector("[data-testid=opp-card]", { timeout: 90000 }); await d.waitForTimeout(1500);
await d.screenshot({ path: "submission/screenshots/desktop-radar.png" });
for (const [path, sel] of [["discover", "discovery-table"], ["track", "track-summary"], ["health", "health"], ["method", null], ["wallet", "wallet-picker"]]) {
  await d.goto(`${base}/${path}`); if (sel) await d.waitForSelector(`[data-testid=${sel}]`, { timeout: 60000 }); await d.waitForTimeout(1500);
  await d.screenshot({ path: `submission/screenshots/desktop-${path}.png` });
}
if (pool) { await d.goto(`${base}/research/${pool}`); await d.waitForSelector("[data-testid=report-title]", { timeout: 90000 }); await d.waitForTimeout(2500); await d.screenshot({ path: "submission/screenshots/desktop-research.png", fullPage: false }); await d.screenshot({ path: "submission/screenshots/desktop-research-full.png", fullPage: true }); }
const m = await b.newPage({ ...devices["Pixel 7"] });
await m.goto(base); await m.waitForSelector("[data-testid=opp-card]", { timeout: 90000 }); await m.waitForTimeout(1200);
await m.screenshot({ path: "submission/screenshots/android-radar.png" });
if (pool) { await m.goto(`${base}/research/${pool}`); await m.waitForSelector("[data-testid=report-title]", { timeout: 90000 }); await m.waitForTimeout(2000); await m.screenshot({ path: "submission/screenshots/android-research.png" }); }
await m.goto(`${base}/track`); await m.waitForSelector("[data-testid=track-summary]", { timeout: 60000 }); await m.waitForTimeout(1000); await m.screenshot({ path: "submission/screenshots/android-track.png" });
await b.close();
console.log("screenshots done");
