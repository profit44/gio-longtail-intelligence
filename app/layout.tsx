import type { Metadata, Viewport } from "next";
import Nav from "@/components/Nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "GIO Longtail Intelligence: discover what the market has not noticed yet",
  description: "An autonomous, evidence-first research agent for Solana's long tail. CoinGecko market + on-chain data, Solana RPC cross-checks, transparent risk scoring and a public, hash-chained track record.",
  icons: { icon: "/logo.svg" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#06090f" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Nav />
        <main className="shell">{children}</main>
        <footer className="shell"><div className="foot"><span>GIO Longtail Intelligence · market and on-chain data by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">CoinGecko API</a> · on-chain reads via Solana RPC</span><span>Not financial advice. <a href="https://github.com/profit44/gio-longtail-intelligence" target="_blank" rel="noopener noreferrer">Source on GitHub</a></span></div></footer>
      </body>
    </html>
  );
}
