import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Transaction } from "@solana/web3.js";
import type { AccountInfo, Pricing } from "./types";

const STORE = "kk_session";

function load(): { token: string; wallet: string } | null {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "null");
  } catch {
    return null;
  }
}
function save(v: { token: string; wallet: string } | null) {
  try {
    if (v) localStorage.setItem(STORE, JSON.stringify(v));
    else localStorage.removeItem(STORE);
  } catch {
    /* storage unavailable: session lasts until reload */
  }
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function api<T>(path: string, opts: { method?: string; body?: unknown; token?: string | null } = {}): Promise<T> {
  const res = await fetch(path, {
    method: opts.method ?? "GET",
    headers: {
      ...(opts.body ? { "Content-Type": "application/json" } : {}),
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error ?? `Request failed (${res.status})`), { code: json.code, status: res.status });
  return json as T;
}

interface Session {
  token: string | null;
  account: AccountInfo | null;
  pricing: Pricing | null;
  busy: string;
  error: string;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  startTrial: () => Promise<void>;
  pay: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<Session | null>(null);
export const useSession = () => useContext(Ctx)!;

export function SessionProvider({ children }: { children: ReactNode }) {
  const { publicKey, signMessage, signTransaction } = useWallet();
  const wallet = publicKey?.toBase58() ?? null;
  const [sess, setSess] = useState(load);
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [pricing, setPricing] = useState<Pricing | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  // Session only counts for the wallet that's connected right now.
  const token = sess && sess.wallet === wallet ? sess.token : null;

  const refresh = useCallback(async () => {
    if (!token) {
      setAccount(null);
      return;
    }
    try {
      const r = await api<{ account: AccountInfo; pricing: Pricing }>("/api/account", { token });
      setAccount(r.account);
      setPricing(r.pricing);
    } catch (e) {
      if ((e as { status?: number }).status === 401) {
        save(null);
        setSess(null);
      }
    }
  }, [token]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const signIn = () =>
    run("Signing in…", async () => {
      if (!wallet) throw new Error("Connect a wallet first.");
      if (!signMessage) throw new Error("This wallet can't sign messages. Try Phantom, Solflare, or your Seeker wallet.");
      const { message } = await api<{ message: string }>(`/api/auth/nonce?wallet=${wallet}`);
      const sig = await signMessage(new TextEncoder().encode(message));
      const r = await api<{ token: string; wallet: string }>("/api/auth/verify", { method: "POST", body: { wallet, signature: b64(sig) } });
      save(r);
      setSess(r);
    });

  const signOut = () =>
    run("", async () => {
      await api("/api/auth/logout", { method: "POST", token }).catch(() => {});
      save(null);
      setSess(null);
      setAccount(null);
    });

  const startTrial = () =>
    run("Checking wallet…", async () => {
      await api("/api/trial", { method: "POST", token });
      await refresh();
    });

  const pay = () =>
    run("Waiting for wallet…", async () => {
      if (!signTransaction) throw new Error("This wallet can't sign transactions.");
      const { tx } = await api<{ tx: string }>("/api/pay/build", { method: "POST", token });
      const signed = await signTransaction(Transaction.from(fromB64(tx)));
      setBusy("Confirming payment…");
      const r = await api<{ paidUntil?: number; pending?: boolean; signature: string }>("/api/pay/submit", {
        method: "POST",
        token,
        body: { tx: b64(signed.serialize()) },
      });
      if (r.pending) {
        // Network was slow: keep checking for the payment for ~30s.
        for (let i = 0; i < 8; i++) {
          await new Promise((ok) => setTimeout(ok, 4000));
          try {
            await api("/api/pay/claim", { method: "POST", token, body: { signature: r.signature } });
            break;
          } catch (e) {
            if ((e as { code?: string }).code !== "pending" || i === 7) {
              throw new Error(`${(e as Error).message} Your payment ID: ${r.signature}`);
            }
          }
        }
      }
      await refresh();
    });

  return (
    <Ctx.Provider value={{ token, account, pricing, busy, error, signIn, signOut, startTrial, pay, refresh }}>{children}</Ctx.Provider>
  );
}
