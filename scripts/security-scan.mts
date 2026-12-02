/**
 * Repository secret scan: fails if any tracked/untracked (non-ignored) file contains something that looks like a
 * credential, or if a real .env file would be committed.   npm run security:scan
 */
import { execSync } from "node:child_process";
import fs from "node:fs";

const files = execSync("git ls-files --cached --others --exclude-standard", { encoding: "utf8" }).split("\n").filter(Boolean);
const PATTERNS: [string, RegExp][] = [
  ["CoinGecko key assignment", /COINGECKO_API_KEY\s*=\s*['"]?CG-[A-Za-z0-9]{10,}/],
  ["CoinGecko key in header", /x-cg-(?:pro|demo)-api-key["']?\s*[:=]\s*["']CG-[A-Za-z0-9]{10,}/i],
  ["CoinGecko key literal", /\bCG-[A-Za-z0-9]{20,}\b/],
  ["OpenAI-style key", /\bsk-[A-Za-z0-9]{32,}/],
  ["GitHub token", /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ["Vercel token", /\bvercel_[A-Za-z0-9]{20,}/i],
  ["Helius-style RPC key", /api-key=[0-9a-f]{8}-[0-9a-f]{4}-/i],
  ["Private key block", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ["Solana secret key array", /\[\s*(?:\d{1,3}\s*,\s*){63}\d{1,3}\s*\]/],
];
const problems: string[] = [];
for (const f of files) {
  if (/^\.env(\.|$)/.test(f.split("/").pop()!) && !f.endsWith(".env.example")) problems.push(`${f}: env file would be committed`);
  if (!fs.existsSync(f) || fs.statSync(f).size > 3_000_000 || /\.(png|jpg|mp4|db|ico|woff2?)$/.test(f)) continue;
  const text = fs.readFileSync(f, "utf8");
  for (const [name, re] of PATTERNS) if (re.test(text) && !f.endsWith("security-scan.mts")) problems.push(`${f}: ${name}`);
}
const ignore = fs.readFileSync(".gitignore", "utf8");
if (!/^\.env$/m.test(ignore)) problems.push(".gitignore does not ignore .env");
if (problems.length) { console.error("SECRET SCAN FAILED\n" + problems.join("\n")); process.exit(1); }
console.log(`Secret scan passed: ${files.length} files checked, .env ignored, no credentials found.`);
