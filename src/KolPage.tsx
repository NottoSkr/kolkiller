import { useEffect, useState } from "react";
import { api } from "./session";
import type { Confidence } from "./types";

interface Holding {
  mint: string; symbol: string; name: string; amount: number; pctOfSupply: number | null; usdValue: number | null;
  how?: { bought: number; boughtSol: number; receivedFree: number; firstTx: string | null; createdByThem: boolean };
}
interface Activity {
  mint: string; symbol: string; name: string; buys: number; sells: number; transfersIn: number; transfersOut: number;
  tokensBought: number; tokensSold: number; solSpent: number; solReceived: number; usdSpent: number; usdReceived: number;
  pctOfSupplyBought: number | null; firstTime: number; lastTime: number;
}
interface PageData {
  handle: string;
  name?: string;
  wallets: {
    address: string; confidence: Confidence; counted: boolean; sourceUrl: string; note?: string;
    holdings: Holding[]; activity: Activity[]; activityCovers: { txs: number; since: number | null };
  }[];
  cached?: boolean;
}

const fmt = (n: number, d = 2) => n.toLocaleString(undefined, { maximumFractionDigits: d });
const pct = (n: number | null) => (n == null ? "–" : `${n < 0.01 && n > 0 ? "<0.01" : fmt(n, 2)}%`);
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const coinName = (c: { symbol: string; name: string; mint: string }) => c.symbol || c.name || short(c.mint);
const when = (t: number) => new Date(t * 1000).toLocaleString();

const LABEL: Record<Confidence, string> = {
  "self-posted": "Posted by them",
  "linked-account": "Linked by them",
  "public-attribution": "Publicly tied",
  "tracker-label": "Tracker label",
  "funding-link": "Funding link only",
};

export default function KolPage({ handle }: { handle: string }) {
  const [data, setData] = useState<PageData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<PageData>(`/api/kolpage?handle=${encodeURIComponent(handle)}`).then(setData).catch((e) => setError(e.message));
  }, [handle]);

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <a href="/" className="text-sm text-zinc-500 hover:underline">
        ← KOL <span className="text-red-500">Killer</span>
      </a>
      <h1 className="mt-2 text-2xl font-black">{data?.name ?? `@${handle}`}</h1>
      <a className="text-sm text-zinc-400 hover:underline" href={`https://x.com/${handle}`} target="_blank" rel="noreferrer">
        @{handle} on X
      </a>

      {!data && !error && <p className="mt-6 text-sm text-zinc-400">Loading wallets, holdings and activity… (up to ~20s)</p>}
      {error && <p className="mt-6 rounded-lg bg-red-950 p-3 text-sm text-red-300">{error}</p>}

      {data?.wallets.map((w) => (
        <section key={w.address} className="mt-6 rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-sm">
          <div className="flex items-center justify-between gap-2">
            <a className="font-mono hover:underline" href={`https://solscan.io/account/${w.address}`} target="_blank" rel="noreferrer">
              {short(w.address)}
            </a>
            <span className={`rounded px-2 py-0.5 text-xs ${w.counted ? "bg-emerald-900 text-emerald-300" : "bg-amber-950 text-amber-300"}`}>
              {LABEL[w.confidence]}
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            {w.note}{" "}
            <a className="underline" href={w.sourceUrl} target="_blank" rel="noreferrer">
              Proof
            </a>
          </p>

          <h3 className="mt-4 font-bold text-zinc-300">Holding now</h3>
          <p className="text-xs text-zinc-500">
            Big holdings (5%+ of supply) show whether they were bought or received free. Famous wallets often get sent tokens they never asked for.
          </p>
          {w.holdings.length === 0 ? (
            <p className="text-zinc-500">No tokens.</p>
          ) : (
            <ul className="mt-1 space-y-1 text-xs">
              {w.holdings.slice(0, 25).map((h) => (
                <li key={h.mint}>
                  <div className="flex justify-between gap-2">
                    <a className="hover:underline" href={`/?coin=${h.mint}`}>
                      {coinName(h)}
                    </a>
                    <span className={`text-right ${h.pctOfSupply != null && h.pctOfSupply >= 5 ? "font-bold text-red-300" : "text-zinc-400"}`}>
                      {fmt(h.amount, 0)} · {pct(h.pctOfSupply)} of supply{h.usdValue != null && ` · $${fmt(h.usdValue, 0)}`}
                    </span>
                  </div>
                  {h.how && (
                    <div className="text-right text-zinc-500">
                      {h.how.createdByThem && <span className="font-semibold text-red-300">this wallet created the coin · </span>}
                      {h.how.bought > 0 && <>bought {fmt(h.how.bought, 0)} for {fmt(h.how.boughtSol, 2)} SOL</>}
                      {h.how.bought > 0 && h.how.receivedFree > 0 && " · "}
                      {h.how.receivedFree > 0 && <span className="text-amber-300">received {fmt(h.how.receivedFree, 0)} without paying</span>}
                      {h.how.bought === 0 && h.how.receivedFree === 0 && "how it arrived: not found in recent history"}
                      {h.how.firstTx && (
                        <>
                          {" · "}
                          <a className="underline" href={`https://solscan.io/tx/${h.how.firstTx}`} target="_blank" rel="noreferrer">
                            proof
                          </a>
                        </>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          <h3 className="mt-4 font-bold text-zinc-300">Recent activity by coin</h3>
          <p className="text-xs text-zinc-500">
            Last {w.activityCovers.txs} transactions{w.activityCovers.since ? ` (since ${when(w.activityCovers.since)})` : ""}.
          </p>
          {w.activity.length === 0 ? (
            <p className="text-zinc-500">No recent trades.</p>
          ) : (
            <ul className="mt-1 space-y-2 text-xs">
              {w.activity.slice(0, 40).map((a) => (
                <li key={a.mint} className="rounded-lg border border-zinc-800 p-2">
                  <div className="flex justify-between gap-2">
                    <a className="font-semibold hover:underline" href={`/?coin=${a.mint}`}>
                      {coinName(a)}
                    </a>
                    <span className="text-zinc-500">{when(a.lastTime)}</span>
                  </div>
                  <div className="mt-0.5 text-zinc-400">
                    {a.buys > 0 && (
                      <>
                        <span className="text-green-400">{a.buys} buy{a.buys > 1 ? "s" : ""}</span> {fmt(a.solSpent, 2)} SOL
                        {a.usdSpent > 0.05 && ` + $${fmt(a.usdSpent)}`}
                        {a.pctOfSupplyBought != null && (
                          <span className={a.pctOfSupplyBought >= 5 ? "font-bold text-red-300" : ""}> ({pct(a.pctOfSupplyBought)} of supply)</span>
                        )}
                        {" · "}
                      </>
                    )}
                    {a.sells > 0 && (
                      <>
                        <span className="text-red-400">{a.sells} sell{a.sells > 1 ? "s" : ""}</span> {fmt(a.solReceived, 2)} SOL
                        {a.usdReceived > 0.05 && ` + $${fmt(a.usdReceived)}`}
                        {" · "}
                      </>
                    )}
                    {a.transfersIn > 0 && <>{a.transfersIn} in by transfer · </>}
                    {a.transfersOut > 0 && <>{a.transfersOut} out by transfer · </>}
                    first {when(a.firstTime)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      {data && (
        <p className="mt-6 text-center text-xs text-zinc-600">
          On-chain facts only. "Tracker label" wallets are labeled by a third party and aren&apos;t confirmed by the KOL.{" "}
          {data.cached && "Saved result (under 5 min old)."}
        </p>
      )}
    </main>
  );
}
