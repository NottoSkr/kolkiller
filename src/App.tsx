import { useEffect, useState } from "react";
import ReceiptCard from "./ReceiptCard";
import AccountPanel from "./AccountPanel";
import WalletMap from "./WalletMap";
import { Avatar } from "./Avatar";
import CoinCard, { type CoinResult } from "./CoinCard";
import { api, useSession } from "./session";
import type { ReceiptResponse, WalletLink } from "./types";

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const [post, setPost] = useState(params.get("post") ?? "");
  const [ca, setCa] = useState(params.get("ca") ?? "");
  const [data, setData] = useState<ReceiptResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { token, refresh } = useSession();
  const [paywall, setPaywall] = useState(false);
  const [mode, setMode] = useState<"receipt" | "coin">(params.get("coin") ? "coin" : "receipt");
  const [coinCa, setCoinCa] = useState(params.get("coin") ?? "");
  const [coin, setCoin] = useState<CoinResult | null>(null);

  async function lookupCoin(c = coinCa) {
    setLoading(true);
    setError("");
    setCoin(null);
    try {
      setCoin(await api<CoinResult>(`/api/coin?ca=${encodeURIComponent(c.trim())}`, { token }));
      window.history.replaceState(null, "", `/?coin=${encodeURIComponent(c.trim())}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  const [kolInput, setKolInput] = useState("");
  const [kol, setKol] = useState<{ handle: string; name?: string; wallets: WalletLink[] } | null>(null);
  const [kolError, setKolError] = useState("");

  const [kolList, setKolList] = useState<{ h: string; n: string; proven: boolean; a?: string[] }[]>([]);
  useEffect(() => {
    api<{ h: string; n: string; proven: boolean; a?: string[] }[]>("/api/kols").then(setKolList).catch(() => {});
  }, []);
  const q = kolInput.trim().replace(/^@/, "").toLowerCase();
  const suggestions = q
    ? kolList
        .map((k) => {
          const h = k.h, n = k.n.toLowerCase(), a = k.a ?? [];
          const score = h === q || a.includes(q) ? 0 : h.startsWith(q) || a.some((x) => x.startsWith(q)) ? 1 : n.startsWith(q) ? 2 : h.includes(q) ? 3 : n.includes(q) ? 4 : 9;
          return { k, score };
        })
        .filter((x) => x.score < 9)
        .sort((a, b) => a.score - b.score || Number(b.k.proven) - Number(a.k.proven) || a.k.h.length - b.k.h.length)
        .slice(0, 2)
        .map((x) => x.k)
    : [];

  async function lookupKol(handle = kolInput) {
    setKolError("");
    setKol(null);
    try {
      setKol(await api(`/api/kol?handle=${encodeURIComponent(handle.trim().replace(/^@/, ""))}`));
    } catch (e) {
      setKolError((e as Error).message);
    }
  }

  useEffect(() => {
    api<{ paywall: boolean }>("/api/config")
      .then((c) => setPaywall(c.paywall))
      .catch(() => {});
  }, []);

  async function lookup(p = post, c = ca) {
    setLoading(true);
    setError("");
    setData(null);
    const typed = p.trim();
    if (typed && !/\/status(es)?\/\d/.test(typed) && /^@?[A-Za-z0-9_]{1,15}$/.test(typed.replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, ""))) {
      // A handle, not a post: receipts need one specific post. Point them to the KOL lookup instead.
      setKolInput(typed.replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, "").replace(/^@/, ""));
      setError("A receipt needs a link to one specific X post (x.com/handle/status/...). To see this KOL's wallets and holdings, use \"Look up a KOL\" below (filled in for you).");
      setLoading(false);
      return;
    }
    try {
      if (!p.trim() && c.trim()) {
        // Only a CA? That's a coin lookup.
        setMode("coin");
        setCoinCa(c.trim());
        setLoading(false);
        return lookupCoin(c.trim());
      }
      const q = new URLSearchParams({ post: p.trim(), ca: c.trim() });
      const json = await api<ReceiptResponse>(`/api/receipt?${q}`, { token });
      setData(json);
      window.history.replaceState(null, "", `/?${q}`); // makes the receipt shareable
      if (paywall) refresh(); // updates "lookups today"
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  // Shared link opened? Show it (free if the receipt already exists).
  useEffect(() => {
    if (params.get("coin")) lookupCoin(params.get("coin")!);
    else if (post && ca) lookup(post, ca);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <header className="pt-2">
        <h1 className="wordmark text-[2.6rem] sm:text-5xl">KOL KILLER</h1>
        <p className="mt-5 max-w-sm text-base leading-snug text-zinc-200">
          They posted the coin. Here&apos;s what their wallets did before and after. Pulled straight from the chain.
        </p>
      </header>

      {paywall && <AccountPanel />}

      <div className="mt-6 flex gap-2">
        {(["receipt", "coin"] as const).map((m) => (
          <button
            key={m}
            onClick={() => {
              setMode(m);
              setError("");
            }}
            className={`flex-1 rounded-xl border-2 py-2.5 text-sm font-bold transition-colors ${mode === m ? "border-ink bg-sticker text-ink shadow-[3px_3px_0_#000]" : "border-zinc-700 bg-zinc-900/70 text-zinc-300"}`}
          >
            {m === "receipt" ? "🧾 KOL receipt" : "🔎 Coin lookup"}
          </button>
        ))}
      </div>

      {mode === "receipt" ? (
      <form
        className="mt-4 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          lookup();
        }}
      >
        <input
          className="w-full rounded-xl border border-zinc-700 bg-zinc-900/80 px-3 py-3 text-sm outline-none focus:border-sticker"
          placeholder="X post link (https://x.com/handle/status/...), not just a handle"
          value={post}
          onChange={(e) => setPost(e.target.value)}
          inputMode="url"
        />
        <input
          className="w-full rounded-xl border border-zinc-700 bg-zinc-900/80 px-3 py-3 font-mono text-sm outline-none focus:border-sticker"
          placeholder="Token CA (optional: leave blank to see every coin they traded around the post)"
          value={ca}
          onChange={(e) => setCa(e.target.value)}
          autoCapitalize="off"
          autoCorrect="off"
        />
        <button disabled={loading || (!post && !ca)} className="w-full btn-sticker py-3 text-lg">
          {loading ? "Pulling receipts…" : "Get receipt"}
        </button>
      </form>
      ) : (
        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            lookupCoin();
          }}
        >
          <input
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900/80 px-3 py-3 font-mono text-sm outline-none focus:border-sticker"
            placeholder="Token contract address (CA)"
            value={coinCa}
            onChange={(e) => setCoinCa(e.target.value)}
            autoCapitalize="off"
            autoCorrect="off"
          />
          <button disabled={loading || !coinCa} className="w-full btn-sticker py-3 text-lg">
            {loading ? "Checking creator, early buyers, KOLs… (up to ~30s)" : "Look up coin"}
          </button>
        </form>
      )}

      {error && <p className="mt-4 rounded-lg bg-red-950 p-3 text-sm text-red-300">{error}</p>}
      {mode === "receipt" && data && (
        <ReceiptCard
          data={data}
          onPickCoin={(mint) => {
            setCa(mint);
            lookup(post, mint);
          }}
        />
      )}
      {mode === "coin" && coin && <CoinCard data={coin} />}

      <section className="mt-10">
        <h2 className="font-display text-lg text-zinc-100">Look up a KOL</h2>
        <p className="text-sm text-zinc-400">Handle, nickname or wallet address.</p>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const raw = kolInput.trim().replace(/^@/, "");
            if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(raw)) {
              window.location.href = `/kol/${raw}`;
              return;
            }
            // Exact handle or nickname → that KOL; otherwise the top suggestion; otherwise what was typed.
            const h = suggestions[0] && (suggestions[0].h === q || suggestions[0].a?.includes(q) || suggestions.length === 1) ? suggestions[0].h : q;
            if (h) window.location.href = `/kol/${h}`;
          }}
        >
          <input
            className="flex-1 rounded-xl border border-zinc-700 bg-zinc-900/80 px-3 py-2 text-sm outline-none focus:border-sticker"
            placeholder="@handle or wallet address"
            value={kolInput}
            onChange={(e) => setKolInput(e.target.value)}
            autoCapitalize="off"
            autoCorrect="off"
          />
          <button disabled={!kolInput.trim()} className="rounded-lg bg-zinc-800 px-4 text-sm font-semibold disabled:opacity-40">
            Show
          </button>
        </form>
        {suggestions.length > 0 && (
          <div className="mt-1 overflow-hidden rounded-lg border border-zinc-800">
            {suggestions.map((k) => (
              <button
                key={k.h}
                type="button"
                onClick={() => {
                  window.location.href = `/kol/${k.h}`;
                }}
                className="flex w-full items-center justify-between bg-zinc-900 px-3 py-2 text-left text-sm hover:bg-zinc-800"
              >
                <span className="flex items-center gap-2">
                  <Avatar handle={k.h} name={k.n} size={24} />
                  <span>
                    {k.n} <span className="text-zinc-500">@{k.h}</span>
                  </span>
                </span>
                <span className={`text-xs ${k.proven ? "text-emerald-300" : "text-amber-300"}`}>{k.proven ? "proven" : "tracker label"}</span>
              </button>
            ))}
          </div>
        )}
        {kolError && <p className="mt-2 text-sm text-red-300">{kolError}</p>}
        {kol && (
          <div className="mt-3">
            <WalletMap handle={kol.handle} name={kol.name} wallets={kol.wallets} />
          </div>
        )}
      </section>

      <p className="mt-10 text-center text-xs text-zinc-600">
        Wallets are only matched when publicly verified. Data shows trades and timestamps, not intent.
      </p>
    </main>
  );
}
