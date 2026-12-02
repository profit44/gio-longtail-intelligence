"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
const ITEMS = [["/", "Radar"], ["/discover", "Discovery"], ["/wallet", "Wallet"], ["/track", "Track record"], ["/health", "API health"], ["/method", "Method"]] as const;
export default function Nav() {
  const p = usePathname() || "/";
  return (
    <header className="top">
      <div className="topin">
        <Link href="/" className="brand" style={{ color: "inherit", textDecoration: "none" }}>
          <img src="/logo.svg" alt="" width={30} height={30} />
          <span>GIO <b>LONGTAIL</b><small>Discover what the market has not noticed yet.</small></span>
        </Link>
        <nav className="nav" aria-label="Main">
          {ITEMS.map(([href, label]) => <Link key={href} href={href} className={(href === "/" ? p === "/" : p.startsWith(href)) || (href === "/" && p.startsWith("/research")) ? "on" : ""}>{label}</Link>)}
        </nav>
        <Attribution />
      </div>
    </header>
  );
}
export function Attribution() {
  return <a className="attr" href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer" data-testid="attribution"><i />DATA BY COINGECKO API</a>;
}
