"use client";
import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { useEffect, useState, useSyncExternalStore } from "react";

export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
export const DEVNET = "solana:devnet";
export const DEVNET_RPC = "https://api.devnet.solana.com";

const isSolanaWallet = (w: Wallet) => w.chains.some((c) => c.startsWith("solana:")) && "standard:connect" in w.features;

/** Wallet Standard discovery: Phantom, Solflare, Backpack… register themselves; no adapter library needed. */
export function useSolanaWallets(): readonly Wallet[] {
  const [api] = useState(() => (typeof window === "undefined" ? null : getWallets()));
  const sub = (cb: () => void) => { if (!api) return () => {}; const a = api.on("register", cb); const b = api.on("unregister", cb); return () => { a(); b(); }; };
  const snap = () => (api ? api.get() : EMPTY);
  const all = useSyncExternalStore(sub, snap, () => EMPTY);
  return all.filter(isSolanaWallet);
}
const EMPTY: readonly Wallet[] = [];

const KEY = "gio.wallet";
export function useConnection() {
  const wallets = useSolanaWallets();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [account, setAccount] = useState<WalletAccount | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    // restore a previous silent connection if the same wallet is present
    const name = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    const w = wallets.find((x) => x.name === name);
    if (w && !account && w.accounts[0]) { setWallet(w); setAccount(w.accounts[0]); }
  }, [wallets, account]);
  async function connect(w: Wallet) {
    setError(null);
    try {
      const f = w.features["standard:connect"] as { connect: (i?: { silent?: boolean }) => Promise<{ accounts: readonly WalletAccount[] }> };
      const r = await f.connect();
      const acc = r.accounts[0] || w.accounts[0];
      if (!acc) throw new Error("wallet returned no account");
      setWallet(w); setAccount(acc); localStorage.setItem(KEY, w.name);
    } catch (e) { setError((e as Error).message || "connection rejected"); }
  }
  async function disconnect() {
    try { const f = wallet?.features["standard:disconnect"] as { disconnect: () => Promise<void> } | undefined; await f?.disconnect(); } catch { /* ignore */ }
    setWallet(null); setAccount(null); localStorage.removeItem(KEY);
  }
  return { wallets, wallet, account, error, connect, disconnect };
}

const ALPH = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function base58(bytes: Uint8Array): string {
  let n = 0n; for (const b of bytes) n = n * 256n + BigInt(b);
  let s = ""; while (n > 0n) { s = ALPH[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b === 0) s = "1" + s; else break; }
  return s;
}

/**
 * Build a devnet-only Memo transaction "GIO-LONGTAIL v1 report <sha256>" and ask the user's wallet to sign + send it.
 * No transfer instruction is included; it costs only the devnet fee (worthless test SOL). Mainnet is never used.
 */
export async function anchorReportOnDevnet(wallet: Wallet, account: WalletAccount, hash: string): Promise<string> {
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error("invalid report hash");
  const { Connection, PublicKey, Transaction, TransactionInstruction } = await import("@solana/web3.js");
  const { Buffer } = await import("buffer");
  const conn = new Connection(DEVNET_RPC, "confirmed");
  const payer = new PublicKey(account.address);
  const memo = `GIO-LONGTAIL v1 report ${hash}`;
  const tx = new Transaction({ feePayer: payer, ...(await conn.getLatestBlockhash("confirmed")) }).add(
    new TransactionInstruction({ programId: new PublicKey(MEMO_PROGRAM_ID), keys: [{ pubkey: payer, isSigner: true, isWritable: false }], data: Buffer.from(memo, "utf8") }),
  );
  const bytes = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
  const send = wallet.features["solana:signAndSendTransaction"] as { signAndSendTransaction: (...i: any[]) => Promise<{ signature: Uint8Array }[]> } | undefined;
  if (send) {
    const [out] = await send.signAndSendTransaction({ account, transaction: new Uint8Array(bytes), chain: DEVNET });
    return base58(out.signature);
  }
  const sign = wallet.features["solana:signTransaction"] as { signTransaction: (...i: any[]) => Promise<{ signedTransaction: Uint8Array }[]> } | undefined;
  if (!sign) throw new Error("this wallet cannot sign Solana transactions");
  const [signed] = await sign.signTransaction({ account, transaction: new Uint8Array(bytes), chain: DEVNET });
  return conn.sendRawTransaction(signed.signedTransaction);
}
