import { useEffect, useState } from "react";
import ReceiptCard from "./ReceiptCard";
import AccountPanel from "./AccountPanel";
import { api, useSession } from "./session";
import type { ReceiptResponse } from "./types";

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const [post, setPost] = useState(params.get("post") ?? "");
  const [ca, setCa] = useState(params.get("ca") ?? "");
  const [data, setData] = useState<ReceiptResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { token, refresh } = useSession();
  const [paywall, setPaywall] = useState(false);

  useEffect(() => {
    api<{ paywall: boolean }>("/api/config")
      .then((c) => setPaywall(c.paywall))
      .catch(() => {});
  }, []);

  async function lookup(p = post, c = ca) {
    setLoading(true);
    setError("");
    setData(null);
    try {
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
    if (post && ca) lookup(post, ca);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <h1 className="text-3xl font-black tracking-tight">
        KOL <span className="text-red-500">Killer</span>
      </h1>
      <p className="mt-1 text-sm text-zinc-400">
        Receipts on KOL calls. Did they buy before the post and sell into your buys? On-chain facts only.
      </p>

      {paywall && <AccountPanel />}

      <form
        className="mt-6 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          lookup();
        }}
      >
        <input
          className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-3 text-sm outline-none focus:border-red-500"
          placeholder="X post link (https://x.com/handle/status/...)"
          value={post}
          onChange={(e) => setPost(e.target.value)}
          inputMode="url"
        />
        <input
          className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-3 font-mono text-sm outline-none focus:border-red-500"
          placeholder="Token contract address (CA)"
          value={ca}
          onChange={(e) => setCa(e.target.value)}
          autoCapitalize="off"
          autoCorrect="off"
        />
        <button disabled={loading || !post || !ca} className="w-full rounded-lg bg-red-600 py-3 font-bold disabled:opacity-40">
          {loading ? "Pulling receipts…" : "Get receipt"}
        </button>
      </form>

      {error && <p className="mt-4 rounded-lg bg-red-950 p-3 text-sm text-red-300">{error}</p>}
      {data && <ReceiptCard data={data} />}

      <p className="mt-10 text-center text-xs text-zinc-600">
        Wallets are only matched when publicly verified. Data shows trades and timestamps, not intent.
      </p>
    </main>
  );
}
