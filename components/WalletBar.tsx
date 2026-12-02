"use client";
import { short } from "./ui";
import type { useConnection } from "./wallet";
export default function WalletBar({ c }: { c: ReturnType<typeof useConnection> }) {
  if (c.account) return <div className="row" data-testid="wallet-connected"><span className="pill live"><span className="dot" />{c.wallet?.name}: {short(c.account.address, 5)}</span><button className="btn ghost small" onClick={c.disconnect}>Disconnect</button></div>;
  return (
    <div className="row" data-testid="wallet-picker">
      {c.wallets.length ? c.wallets.map((w) => <button key={w.name} className="btn small" onClick={() => c.connect(w)} data-testid="connect-wallet">{w.icon ? <img src={w.icon} alt="" width={16} height={16} /> : null}Connect {w.name}</button>)
        : <span className="dim">No Solana wallet detected. Install <a href="https://phantom.com" target="_blank" rel="noopener noreferrer">Phantom</a> (or any Wallet Standard wallet), or paste an address below.</span>}
      {c.error ? <span className="down" data-testid="wallet-error">{c.error}</span> : null}
    </div>
  );
}
