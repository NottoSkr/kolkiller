import { useEffect, useMemo, useState } from "react";
import { api } from "./session";
import type { Confidence } from "./types";
import { CoinIcon } from "./CoinIcon";
import { Avatar } from "./Avatar";

interface Summary {
  bought: number; boughtSol: number; boughtUsd: number; sold: number; soldSol: number; soldUsd: number;
  receivedFree: number; sentOut: number; avgEntrySol: number | null; avgExitSol: number | null; realizedSol: number;
  firstTime: number | null; lastTime: number | null; freeFrom: { wallet: string; tokens: number; isCreator: boolean }[];
}
interface Holding {
  mint: string; symbol: string; name: string; amount: number; pctOfSupply: number | null; usdValue: number | null;
  history?: Summary & { createdByThem: boolean; txCount: number; complete: boolean };
}
interface Activity {
  mint: string; symbol: string; name: string; buys: number; sells: number; transfersIn: number; transfersOut: number;
  tokensBought: number; tokensSold: number; solSpent: number; solReceived: number; usdSpent: number; usdReceived: number;
  pctOfSupplyBought: number | null; firstTime: number; lastTime: number;
}
interface WalletData {
  address: string; confidence: Confidence; counted: boolean; sourceUrl: string; note?: string;
  holdings: Holding[]; activity: Activity[]; activityCovers: { txs: number; since: number | null };
}
interface PageData { handle: string; name?: string; wallets: WalletData[]; cached?: boolean; unknown?: boolean; redirect?: string; wallet?: string }
interface Row {
  signature: string; time: number; side: "buy" | "sell" | "transfer_in" | "transfer_out";
  tokenAmount: number; sol: number; usd: number; counterparty: string | null; balanceAfter: number;
  signedBy?: string; signedByWallet?: boolean;
}
interface FullHistory { rows: Row[]; complete: boolean; creator: string | null; createdByThem: boolean; summary: Summary }

const fmt = (n: number, d = 2) => n.toLocaleString(undefined, { maximumFractionDigits: d });
const big = (n: number) => (n >= 1e9 ? `${fmt(n / 1e9, 2)}B` : n >= 1e6 ? `${fmt(n / 1e6, 2)}M` : n >= 1e3 ? `${fmt(n / 1e3, 1)}K` : fmt(n, 2));
const pct = (n: number | null) => (n == null ? "–" : `${n < 0.01 && n > 0 ? "<0.01" : fmt(n, 2)}%`);
const usd = (n: number | null) => (n == null ? "–" : `$${fmt(n, n < 10 ? 2 : 0)}`);
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const coinName = (c: { symbol: string; name: string; mint: string }) => c.symbol || c.name || short(c.mint);
const when = (t: number) => new Date(t * 1000).toLocaleString(undefined, { month: "short", day: "numeric", year: "2-digit", hour: "numeric", minute: "2-digit" });
const solscan = (k: "tx" | "account" | "token", v: string) => `https://solscan.io/${k}/${v}`;

const LABEL: Record<Confidence, { text: string; cls: string }> = {
  "self-posted": { text: "Posted by them", cls: "bg-green-900 text-green-300" },
  "linked-account": { text: "Linked by them", cls: "bg-emerald-900 text-emerald-300" },
  "public-attribution": { text: "Publicly tied", cls: "bg-sky-900 text-sky-300" },
  "tracker-label": { text: "Tracker label", cls: "bg-amber-950 text-amber-300" },
  "funding-link": { text: "Funding link only", cls: "bg-zinc-800 text-zinc-400" },
  unlinked: { text: "Not a known KOL wallet", cls: "bg-zinc-800 text-zinc-400" },
};

/** How they got the coin, in one tag. */
function howTag(h: Holding): { text: string; cls: string } | null {
  const s = h.history;
  if (!s) return null;
  if (s.createdByThem) return { text: "Created it", cls: "bg-purple-950 text-purple-300" };
  if (s.bought > 0 && s.receivedFree > 0) return { text: "Bought + got free", cls: "bg-amber-950 text-amber-300" };
  if (s.receivedFree > 0) return { text: "Got free", cls: "bg-amber-950 text-amber-300" };
  if (s.bought > 0) return { text: "Bought", cls: "bg-zinc-800 text-zinc-300" };
  return null;
}

const SIDE: Record<Row["side"], { text: string; cls: string }> = {
  buy: { text: "BUY", cls: "text-green-400" },
  sell: { text: "SELL", cls: "text-red-400" },
  transfer_in: { text: "IN (free)", cls: "text-amber-300" },
  transfer_out: { text: "OUT", cls: "text-zinc-400" },
};

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg bg-zinc-950 p-2">
      <div className="text-[11px] text-zinc-500">{label}</div>
      <div className="font-bold">{value}</div>
      {sub && <div className="text-[11px] text-zinc-500">{sub}</div>}
    </div>
  );
}

interface ScoreRow {
  id: string; postUrl: string; ca: string; symbol: string; postTime: number; hours: number; final: boolean;
  heldAtPost: number; boughtBefore: boolean; minutesBefore: number | null; sold: boolean; pctSold: number | null; hoursToSell: number | null;
}
interface Score { receipts: number; heldAtPost: number; boughtBefore: number; soldAfter: number; soldWithin24h: number; rows: ScoreRow[] }

const mm = (m: number) => (m >= 1440 ? `${fmt(m / 1440, 1)}d` : m >= 60 ? `${fmt(m / 60, 1)}h` : `${Math.round(m)}m`);

/** Their record across every receipt run on KOL Killer. Facts only. */
function Scorecard({ handle }: { handle: string }) {
  const [d, setD] = useState<Score | null>(null);
  useEffect(() => {
    api<Score>(`/api/scorecard?handle=${encodeURIComponent(handle)}`).then(setD).catch(() => setD(null));
  }, [handle]);
  if (!d) return null;
  const box = (n: number, label: string) => (
    <div className="tag-sticker rounded-xl bg-sticker p-2 text-center text-ink">
      <div className="font-display text-2xl leading-none">{n}</div>
      <div className="mt-1 text-[11px] font-semibold leading-tight">{label}</div>
    </div>
  );
  return (
    <section className="mt-6">
      <h2 className="font-display text-lg">Receipts</h2>
      {d.receipts === 0 ? (
        <p className="mt-1 text-sm text-zinc-400">
          No receipts yet. Paste one of their X posts and a coin on the <a className="underline" href="/">home page</a> to start their record.
        </p>
      ) : (
        <>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {box(d.receipts, "posts checked")}
            {box(d.boughtBefore, "bought before posting")}
            {box(d.soldAfter, "sold after posting")}
            {box(d.soldWithin24h, "sold within 24h")}
          </div>
          <ul className="mt-3 space-y-1.5 text-sm">
            {d.rows.slice(0, 20).map((r) => (
              <li key={r.id}>
                <a className="flex items-center gap-2 rounded-xl border-2 border-zinc-700 bg-zinc-900/80 p-2 hover:border-sticker" href={`/r/${r.id}`}>
                  <CoinIcon mint={r.ca} label={r.symbol} size={26} />
                  <span className="min-w-0 flex-1">
                    <b>{r.symbol ? `$${r.symbol}` : short(r.ca)}</b> <span className="text-zinc-500">{when(r.postTime)}</span>
                    <span className="block text-xs text-zinc-300">
                      {r.boughtBefore && r.minutesBefore != null ? `Bought ${mm(r.minutesBefore)} before` : r.heldAtPost > 0 ? "Holding at post" : "No buy before"}
                      {" · "}
                      {r.sold ? `sold ${r.pctSold != null ? `${fmt(r.pctSold, 0)}%` : "some"}${r.hoursToSell != null ? ` in ${r.hoursToSell}h` : ""}` : `no sells in ${r.hours}h`}
                      {!r.final && " · window still open"}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

interface SenderInfo {
  address: string;
  kol: { handle: string; name: string; confidence: Confidence } | null;
  isCreator: boolean;
  firstSeen: number | null;
  solBalance: number | null;
  fundedBy: { wallet: string; sol: number; time: number | null; kol: SenderInfo["kol"]; isCreator: boolean } | null;
  sentThisCoin: { recipients: number; tokens: number; complete: boolean; kols: { wallet: string; tokens: number; kol: NonNullable<SenderInfo["kol"]> }[] } | null;
}

const age = (t: number | null) => {
  if (!t) return "unknown";
  const d = (Date.now() / 1000 - t) / 86400;
  return d < 1 ? `${Math.max(1, Math.round(d * 24))} hours old` : d < 60 ? `${Math.round(d)} days old` : `${fmt(d / 365, 1)} years old`;
};

function WhoTag({ w, kol, isCreator }: { w: string; kol: SenderInfo["kol"]; isCreator: boolean }) {
  return (
    <span>
      <a className="font-mono underline" href={solscan("account", w)} target="_blank" rel="noreferrer">{short(w)}</a>
      {isCreator && <b className="ml-1 text-purple-300">the coin&apos;s creator</b>}
      {kol && (
        <a className="ml-1 font-semibold underline" href={`/kol/${kol.handle}`}>
          @{kol.handle}
          {kol.confidence === "tracker-label" ? " (tracker label)" : ""}
        </a>
      )}
    </span>
  );
}

/** Tapped a free transfer: who sent it, who funded them, who else they sent this coin to. */
function SenderPanel({ address, mint, onClose }: { address: string; mint: string; onClose: () => void }) {
  const [d, setD] = useState<SenderInfo | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    setD(null);
    setErr("");
    api<SenderInfo>(`/api/sender?address=${address}&mint=${mint}`).then(setD).catch((e) => setErr(e.message));
  }, [address, mint]);
  return (
    <div className="rounded-lg border-2 border-zinc-300 bg-zinc-950 p-3 text-xs">
      <div className="flex items-center justify-between">
        <b className="text-sm">Sender {short(address)}</b>
        <button className="text-zinc-500 underline" onClick={onClose}>Close</button>
      </div>
      {err && <p className="mt-2 text-red-300">{err}</p>}
      {!d && !err && <p className="mt-2 text-zinc-500">Checking this wallet…</p>}
      {d && (
        <ul className="mt-2 space-y-1.5">
          <li>Who: <WhoTag w={d.address} kol={d.kol} isCreator={d.isCreator} />{!d.kol && !d.isCreator && <span className="text-zinc-500"> not a KOL or the creator</span>}</li>
          <li>Wallet age: {age(d.firstSeen)}{d.solBalance != null && ` · holds ${fmt(d.solBalance, 2)} SOL now`}</li>
          <li>
            First funded by:{" "}
            {d.fundedBy ? (
              <>
                <WhoTag w={d.fundedBy.wallet} kol={d.fundedBy.kol} isCreator={d.fundedBy.isCreator} /> · {fmt(d.fundedBy.sol, 3)} SOL{d.fundedBy.time ? ` on ${when(d.fundedBy.time)}` : ""}
              </>
            ) : (
              <span className="text-zinc-500">not found in its first 25 transactions</span>
            )}
          </li>
          {d.sentThisCoin && (
            <li>
              Sent this coin to <b>{d.sentThisCoin.recipients}</b> wallet{d.sentThisCoin.recipients === 1 ? "" : "s"}
              {!d.sentThisCoin.complete && " (latest 200 transactions)"}
              {d.sentThisCoin.kols.length > 0 && (
                <>
                  , including {d.sentThisCoin.kols.length} on the KOL map:{" "}
                  {d.sentThisCoin.kols.map((x) => (
                    <a key={x.wallet} className="mr-1 font-semibold underline" href={`/kol/${x.kol.handle}`}>
                      @{x.kol.handle}{x.kol.confidence === "tracker-label" ? "*" : ""} ({big(x.tokens)})
                    </a>
                  ))}
                </>
              )}
            </li>
          )}
          {d.sentThisCoin?.kols.some((x) => x.kol.confidence === "tracker-label") && <li className="text-zinc-500">* tracker label, not proven</li>}
        </ul>
      )}
    </div>
  );
}

/** Expanded coin: summary + every transaction. */
function CoinDetail({ wallet, h }: { wallet: string; h: Holding }) {
  const [data, setData] = useState<FullHistory | null>(null);
  const [error, setError] = useState("");
  const [sender, setSender] = useState<string | null>(null);
  useEffect(() => {
    api<FullHistory>(`/api/kolcoin?wallet=${wallet}&mint=${h.mint}`).then(setData).catch((e) => setError(e.message));
  }, [wallet, h.mint]);

  if (error) return <p className="mt-2 text-xs text-red-300">{error}</p>;
  if (!data) return <p className="mt-2 text-xs text-zinc-500">Loading full history…</p>;
  const s = data.summary;
  return (
    <div className="receipt mt-3 space-y-3 p-3">
      <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
        <Stat label="Bought" value={s.bought ? big(s.bought) : "–"} sub={s.boughtSol ? `${fmt(s.boughtSol, 3)} SOL${s.boughtUsd ? ` + $${fmt(s.boughtUsd)}` : ""}` : undefined} />
        <Stat label="Sold" value={s.sold ? big(s.sold) : "–"} sub={s.soldSol ? `${fmt(s.soldSol, 3)} SOL${s.soldUsd ? ` + $${fmt(s.soldUsd)}` : ""}` : undefined} />
        <Stat label="Got free" value={s.receivedFree ? big(s.receivedFree) : "–"} sub={s.sentOut ? `sent out ${big(s.sentOut)}` : undefined} />
        <Stat label="Avg entry" value={s.avgEntrySol ? `${s.avgEntrySol.toPrecision(3)} SOL` : "–"} />
        <Stat label="Avg exit" value={s.avgExitSol ? `${s.avgExitSol.toPrecision(3)} SOL` : "–"} />
        <Stat label="Realized" value={`${s.realizedSol >= 0 ? "+" : ""}${fmt(s.realizedSol, 3)} SOL`} sub="sells minus buys" />
      </div>

      {s.freeFrom.length > 0 && (
        <div className="text-xs text-zinc-400">
          Free tokens came from (tap one to see who it is):{" "}
          {s.freeFrom.map((f) => (
            <span key={f.wallet} className="mr-2">
              {f.wallet === "unknown" ? "unknown" : (
                <button className="font-mono font-semibold underline" onClick={() => setSender(f.wallet)}>
                  {short(f.wallet)}
                </button>
              )}
              {f.isCreator && <b className="text-purple-300"> (the coin&apos;s creator)</b>} · {big(f.tokens)}
            </span>
          ))}
        </div>
      )}

      {sender && <SenderPanel address={sender} mint={h.mint} onClose={() => setSender(null)} />}

      <div className="max-h-80 overflow-y-auto rounded-lg border border-zinc-800">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-zinc-900 text-zinc-500">
            <tr>
              <th className="p-2">When</th>
              <th className="p-2">What</th>
              <th className="p-2 text-right">Tokens</th>
              <th className="p-2 text-right">SOL / $</th>
              <th className="p-2 text-right">Balance after</th>
            </tr>
          </thead>
          <tbody>
            {[...data.rows].reverse().map((r) => (
              <tr key={r.signature} className="border-t border-zinc-800">
                <td className="p-2 whitespace-nowrap">
                  <a className="hover:underline" href={solscan("tx", r.signature)} target="_blank" rel="noreferrer">
                    {when(r.time)}
                  </a>
                </td>
                <td className={`p-2 font-semibold ${SIDE[r.side].cls}`}>
                  {SIDE[r.side].text}
                  {r.signedByWallet === false && (
                    <span className="mt-0.5 block text-[11px] font-normal text-sky-300">
                      Not signed by this wallet. Moved by{" "}
                      <a className="font-mono underline" href={solscan("account", r.signedBy ?? "")} target="_blank" rel="noreferrer">
                        {short(r.signedBy ?? "")}
                      </a>
                      {data.creator === r.signedBy ? " (the coin's creator)" : ""}
                    </span>
                  )}
                  {r.counterparty && (
                    <button className="ml-1 font-mono font-normal text-zinc-500 underline" onClick={() => setSender(r.counterparty)}>
                      {r.side === "transfer_in" ? "from" : "to"} {short(r.counterparty)}
                    </button>
                  )}
                </td>
                <td className="p-2 text-right">{big(r.tokenAmount)}</td>
                <td className="p-2 text-right">{r.sol > 0.0005 ? `${fmt(r.sol, 3)}` : r.usd > 0.05 ? `$${fmt(r.usd)}` : "–"}</td>
                <td className="p-2 text-right">{big(r.balanceAfter)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-zinc-500">
        {data.rows.length} transactions{data.complete ? ", full history" : " (most recent 1,000)"}. Prices exclude network fees.
      </p>
    </div>
  );
}

function WalletSection({ w }: { w: WalletData }) {
  const [sort, setSort] = useState<"value" | "supply">("value");
  const [open, setOpen] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const holdings = useMemo(
    () => [...w.holdings].sort((a, b) => (sort === "value" ? (b.usdValue ?? -1) - (a.usdValue ?? -1) : (b.pctOfSupply ?? 0) - (a.pctOfSupply ?? 0))),
    [w.holdings, sort],
  );
  const shown = showAll ? holdings : holdings.slice(0, 15);
  const total = w.holdings.reduce((s, h) => s + (h.usdValue ?? 0), 0);
  const fivePlus = w.holdings.filter((h) => (h.pctOfSupply ?? 0) >= 5).length;
  const freeBig = w.holdings.filter((h) => (h.history?.receivedFree ?? 0) > 0).length;
  const trades = w.activity.filter((a) => a.buys + a.sells > 0);

  return (
    <section className="mt-6 rounded-2xl border-2 border-zinc-700 bg-zinc-900/80 p-4 text-sm shadow-[4px_4px_0_#000]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <a className="font-mono hover:underline" href={solscan("account", w.address)} target="_blank" rel="noreferrer">
          {short(w.address)}
        </a>
        <a className={`rounded px-2 py-0.5 text-xs ${LABEL[w.confidence].cls}`} href={w.sourceUrl} target="_blank" rel="noreferrer">
          {LABEL[w.confidence].text} · proof
        </a>
      </div>
      {!w.counted && w.confidence !== "unlinked" && <p className="mt-1 text-xs text-amber-300/80">Tracker label only: not confirmed by them, so it isn&apos;t used in receipts.</p>}

      <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <Stat label="Holdings value" value={usd(total)} sub="priced coins only" />
        <Stat label="Coins held" value={String(w.holdings.length)} />
        <Stat label="Holds 5%+ of supply" value={String(fivePlus)} sub="coins" />
        <Stat label="Got free (top coins)" value={String(freeBig)} sub="coins" />
      </div>

      <div className="mt-5 flex items-center justify-between">
        <h2 className="font-bold">Holdings</h2>
        <div className="flex gap-1 text-xs">
          {(["value", "supply"] as const).map((k) => (
            <button key={k} onClick={() => setSort(k)} className={`rounded px-2 py-1 ${sort === k ? "bg-zinc-100 text-zinc-900" : "bg-zinc-800"}`}>
              {k === "value" ? "By $ value" : "By % of supply"}
            </button>
          ))}
        </div>
      </div>
      <p className="text-[11px] text-zinc-500">Tap a coin for its full history.</p>

      <ul className="mt-2 divide-y divide-zinc-800 rounded-lg border border-zinc-800">
        {shown.map((h) => {
          const tag = howTag(h);
          const isOpen = open === h.mint;
          return (
            <li key={h.mint} className="p-2">
              <button className="flex w-full items-center justify-between gap-2 text-left" onClick={() => setOpen(isOpen ? null : h.mint)}>
                <CoinIcon mint={h.mint} label={coinName(h)} size={34} />
                <span className="min-w-0 flex-1">
                  <b>{coinName(h)}</b> <span className="text-zinc-500">{h.name && h.symbol ? h.name : ""}</span>
                  <span className="mt-0.5 flex flex-wrap gap-1">
                    {tag && <span className={`rounded px-1.5 text-[11px] ${tag.cls}`}>{tag.text}</span>}
                    {(h.pctOfSupply ?? 0) >= 5 && <span className="tag-sticker rounded bg-sticker px-1.5 text-[11px] text-ink">{pct(h.pctOfSupply)} of supply</span>}
                    {h.history && h.history.realizedSol !== 0 && (
                      <span className={`rounded px-1.5 text-[11px] ${h.history.realizedSol > 0 ? "bg-green-950 text-green-300" : "bg-zinc-800 text-zinc-400"}`}>
                        realized {h.history.realizedSol > 0 ? "+" : ""}
                        {fmt(h.history.realizedSol, 2)} SOL
                      </span>
                    )}
                  </span>
                </span>
                <span className="shrink-0 text-right text-xs">
                  <div className="font-semibold">{usd(h.usdValue)}</div>
                  <div className="text-zinc-500">
                    {big(h.amount)} · {pct(h.pctOfSupply)}
                  </div>
                  <div className="text-zinc-500">{isOpen ? "▾" : "▸"}</div>
                </span>
              </button>
              {isOpen && (
                <>
                  <a className="mt-1 block font-mono text-[11px] text-zinc-500 hover:underline" href={solscan("token", h.mint)} target="_blank" rel="noreferrer">
                    {h.mint}
                  </a>
                  <CoinDetail wallet={w.address} h={h} />
                </>
              )}
            </li>
          );
        })}
      </ul>
      {holdings.length > 15 && (
        <button className="mt-2 text-xs text-zinc-400 underline" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show fewer" : `Show all ${holdings.length} coins`}
        </button>
      )}

      <h2 className="mt-6 font-bold">Recent trades</h2>
      <p className="text-[11px] text-zinc-500">
        Last {w.activityCovers.txs} transactions{w.activityCovers.since ? ` (since ${when(w.activityCovers.since)})` : ""}. Free transfers in are hidden here.
      </p>
      {trades.length === 0 ? (
        <p className="mt-2 text-xs text-zinc-500">No buys or sells in that window.</p>
      ) : (
        <ul className="mt-2 space-y-1 text-xs">
          {trades.slice(0, 25).map((a) => (
            <li key={a.mint} className="flex justify-between gap-2 rounded bg-zinc-950 px-2 py-1">
              <span className="flex items-center gap-1.5">
                <CoinIcon mint={a.mint} label={coinName(a)} size={20} /> <b>{coinName(a)}</b> <span className="text-zinc-500">{when(a.lastTime)}</span>
              </span>
              <span className="text-right">
                {a.buys > 0 && <span className="text-green-400">{a.buys} buy · {fmt(a.solSpent, 2)} SOL </span>}
                {a.sells > 0 && <span className="text-red-400">{a.sells} sell · {fmt(a.solReceived, 2)} SOL</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function KolPage({ handle }: { handle: string }) {
  const [data, setData] = useState<PageData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<PageData>(`/api/kolpage?handle=${encodeURIComponent(handle)}`)
      .then((d) => {
        // A wallet that belongs to a KOL → open that KOL's page, remembering which wallet was searched.
        if (d.redirect) window.location.replace(`/kol/${d.redirect}?w=${d.wallet}`);
        else setData(d);
      })
      .catch((e) => setError(e.message));
  }, [handle]);

  const h = data?.handle ?? handle;
  const searched = new URLSearchParams(window.location.search).get("w");
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <a href="/" className="text-sm text-zinc-500 hover:underline">
        ← <span className="wordmark-sm">KOL KILLER</span>
      </a>
      <div className="mt-2 flex items-center gap-3">
        {!data?.unknown && <Avatar handle={h} name={data?.name} size={56} />}
        <h1 className="font-display text-2xl leading-tight">{data?.name ?? `@${handle}`}</h1>
      </div>
      {data?.unknown ? (
        <p className="text-sm text-zinc-400">This wallet isn&apos;t linked to any KOL we track. On-chain facts below.</p>
      ) : (
        <a className="text-sm text-zinc-400 hover:underline" href={`https://x.com/${h}`} target="_blank" rel="noreferrer">
          @{h} on X
        </a>
      )}
      {searched && data && !data.unknown && (
        <p className="mt-2 rounded-lg bg-zinc-900 p-2 text-xs text-zinc-300">
          Wallet <span className="font-mono">{searched.slice(0, 4)}…{searched.slice(-4)}</span> is on @{h}&apos;s map{data.wallets.find((w) => w.address === searched)?.counted ? " (proven)." : " (tracker label only, not proven)."}
        </p>
      )}

      {!data && !error && <p className="mt-6 text-sm text-zinc-400">Loading wallets, holdings and history… (up to ~30s)</p>}
      {error && <p className="mt-6 rounded-lg bg-red-950 p-3 text-sm text-red-300">{error}</p>}
      {!data?.unknown && <Scorecard handle={h} />}
      {data && data.wallets.length === 0 && (
        <p className="mt-6 rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-sm text-zinc-300">
          No wallet proven for @{h} yet. We only add a wallet when they posted it themselves or linked it to their X account. Rumored wallets aren&apos;t shown.
        </p>
      )}
      {data?.wallets.map((w) => <WalletSection key={w.address} w={w} />)}

      {data && (
        <p className="mt-6 text-center text-xs text-zinc-600">
          On-chain facts only. &quot;Got free&quot; means tokens arrived with no payment from this wallet. {data.cached && "Saved result (under 5 min old)."}
        </p>
      )}
    </main>
  );
}
