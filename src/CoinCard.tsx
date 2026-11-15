import { Avatar } from "./Avatar";
import type { ReactNode } from "react";
import { CoinIcon } from "./CoinIcon";
import type { Confidence } from "./types";

interface Quote { tokens: number; sol: number; usd: number }
export interface CoinResult {
  mint: string;
  supply: number;
  creator: {
    wallet: string; createSignature: string; launchTime: number | null;
    boughtAtLaunch: number; pctBoughtAtLaunch: number; holdingNow: number; pctOfSupplyNow: number; kol: string | null;
  } | null;
  earlyBuyers: {
    wallet: string; sameBlockAsCreate: boolean; tokensBought: number; pctOfSupplyBought: number;
    holdingNow: number; pctOfSupplyNow: number; insiderProofTx: string | null; kol: string | null;
  }[];
  sameBlockTotals: { wallets: number; pctBought: number; pctHeldNow: number };
  insiders: number;
  kols: {
    handle: string; name?: string; wallet: string; confidence: Confidence; counted: boolean;
    bought: Quote | null; sold: Quote | null; receivedByTransfer: number; sentByTransfer: number; firstBuyTime: number | null; holdingNow: number; pctOfSupplyNow: number;
  }[];
  kolWalletsChecked: number;
  kolCheckNote?: string;
  airdrops?: { to: string; tokens: number; pctOfSupply: number; holdingNow: number; tx: string; time: number | null; kol: string | null }[];
  flow: { windowMinutes: number; buySol: number; sellSol: number; netSol: number; buyUsd: number; sellUsd: number; buyers: number; sellers: number; txs: number };
  holders: { count: number; complete: boolean };
  cached?: boolean;
}

const fmt = (n: number, d = 2) => n.toLocaleString(undefined, { maximumFractionDigits: d });
const pct = (n: number) => `${n < 0.01 && n > 0 ? "<0.01" : fmt(n, 2)}%`;
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const acct = (a: string) => `https://solscan.io/account/${a}`;
const tx = (s: string) => `https://solscan.io/tx/${s}`;
const money = (q: Quote | null) => {
  if (!q) return "–";
  const p = [q.sol > 0.0005 && `${fmt(q.sol, 3)} SOL`, q.usd > 0.05 && `$${fmt(q.usd)}`].filter(Boolean);
  return p.length ? p.join(" + ") : "–";
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-4">
      <h3 className="text-sm font-bold text-zinc-300">{title}</h3>
      <div className="mt-1">{children}</div>
    </div>
  );
}

const W = ({ a }: { a: string }) => (
  <a className="font-mono hover:underline" href={acct(a)} target="_blank" rel="noreferrer">
    {short(a)}
  </a>
);

export default function CoinCard({ data }: { data: CoinResult }) {
  const { creator, flow } = data;
  const flowUp = flow.netSol >= 0;
  return (
    <div className="receipt mt-6 rounded-xl p-4 text-sm">
      <div className="flex items-baseline justify-between">
        <h2 className="flex items-center gap-2 text-lg font-black">
          <CoinIcon mint={data.mint} size={36} /> Coin lookup
        </h2>
        <a className="font-mono text-xs text-zinc-500 hover:underline" href={acct(data.mint)} target="_blank" rel="noreferrer">
          {short(data.mint)}
        </a>
      </div>

      <Section title={`Flow · last ${flow.windowMinutes} min`}>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-zinc-950 p-2">
            <div className="text-xs text-zinc-500">Buys</div>
            <div className="font-bold text-green-400">{fmt(flow.buySol, 2)} SOL</div>
            <div className="text-xs text-zinc-500">{flow.buyers} wallets</div>
          </div>
          <div className="rounded-lg bg-zinc-950 p-2">
            <div className="text-xs text-zinc-500">Sells</div>
            <div className="font-bold text-red-400">{fmt(flow.sellSol, 2)} SOL</div>
            <div className="text-xs text-zinc-500">{flow.sellers} wallets</div>
          </div>
          <div className="rounded-lg bg-zinc-950 p-2">
            <div className="text-xs text-zinc-500">Net</div>
            <div className={`font-bold ${flowUp ? "text-green-400" : "text-red-400"}`}>
              {flowUp ? "+" : ""}
              {fmt(flow.netSol, 2)} SOL
            </div>
            <div className="text-xs text-zinc-500">{flow.txs} txs</div>
          </div>
        </div>
      </Section>

      <Section title="Creator">
        {creator ? (
          <div className="space-y-1">
            <div>
              <W a={creator.wallet} />
              {creator.kol && <span className="ml-2 text-amber-300">@{creator.kol}</span>}
              {creator.launchTime && <span className="ml-2 text-xs text-zinc-500">created {new Date(creator.launchTime * 1000).toLocaleString()}</span>}
            </div>
            <div className="text-zinc-400">
              Bought at launch: {fmt(creator.boughtAtLaunch, 0)} ({pct(creator.pctBoughtAtLaunch)}) · Holds now: {fmt(creator.holdingNow, 0)} (
              {pct(creator.pctOfSupplyNow)})
            </div>
            <a className="text-xs text-zinc-500 underline" href={tx(creator.createSignature)} target="_blank" rel="noreferrer">
              Creation transaction
            </a>
          </div>
        ) : (
          <p className="text-zinc-500">Couldn&apos;t find the creation transaction.</p>
        )}
      </Section>

      <Section title={`Early buyers (first 3 blocks) · ${data.sameBlockTotals.wallets} in the creation block`}>
        {data.sameBlockTotals.wallets > 0 && (
          <p className="mb-1 text-zinc-400">
            Same-block buyers bought {pct(data.sameBlockTotals.pctBought)} of supply and hold {pct(data.sameBlockTotals.pctHeldNow)} now.
          </p>
        )}
        {data.insiders > 0 && (
          <p className="mb-1 font-semibold text-red-300">
            {data.insiders} early buyer{data.insiders > 1 ? "s were" : " was"} funded with SOL by the creator before buying (insider, proof linked).
          </p>
        )}
        {data.earlyBuyers.length === 0 ? (
          <p className="text-zinc-500">No early buyers found.</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {data.earlyBuyers.map((b) => (
              <li key={b.wallet} className="flex flex-wrap items-center gap-x-2">
                <W a={b.wallet} />
                {b.sameBlockAsCreate && <span className="rounded bg-zinc-800 px-1 text-zinc-300">same block</span>}
                {b.insiderProofTx && (
                  <a className="rounded bg-red-950 px-1 text-red-300 underline" href={tx(b.insiderProofTx)} target="_blank" rel="noreferrer">
                    insider: funded by creator
                  </a>
                )}
                {b.kol && <span className="text-amber-300">@{b.kol}</span>}
                <span className="text-zinc-400">
                  bought {pct(b.pctOfSupplyBought)} · holds {pct(b.pctOfSupplyNow)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Airdrops from creator · ${data.airdrops?.length ?? 0}`}>
        {!data.airdrops?.length ? (
          <p className="text-zinc-500">The creator didn&apos;t send this token to any wallets for free.</p>
        ) : (
          <>
            <p className="mb-1 font-semibold text-red-300">
              Creator sent {pct(data.airdrops.reduce((s, a) => s + a.pctOfSupply, 0))} of supply to {data.airdrops.length} wallet
              {data.airdrops.length > 1 ? "s" : ""} for free (insider, proof linked).
            </p>
            <ul className="space-y-1 text-xs">
              {data.airdrops.slice(0, 20).map((a) => (
                <li key={a.tx + a.to} className="flex flex-wrap items-center gap-x-2">
                  <W a={a.to} />
                  {a.kol && <span className="text-amber-300">@{a.kol}</span>}
                  <a className="rounded bg-red-950 px-1 text-red-300 underline" href={tx(a.tx)} target="_blank" rel="noreferrer">
                    got {pct(a.pctOfSupply)} from creator
                  </a>
                  <span className="text-zinc-400">holds {fmt(a.holdingNow, 0)} now</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>

      <Section title={`KOLs · ${data.kols.length} of ${data.kolWalletsChecked} tracked wallets touched this coin`}>
        {data.kolCheckNote && <p className="mb-1 text-xs text-zinc-500">{data.kolCheckNote}</p>}
        {data.kols.length === 0 ? (
          <p className="text-zinc-500">No tracked KOL wallets traded this coin.</p>
        ) : (
          <ul className="space-y-2">
            {data.kols.map((k) => (
              <li key={k.wallet} className="rounded-lg border border-zinc-800 p-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <a className="inline-flex items-center gap-2 font-semibold hover:underline" href={`/kol/${k.handle}`}>
                    <Avatar handle={k.handle} name={k.name} size={22} />
                    {k.name ?? k.handle} <span className="text-zinc-500">@{k.handle}</span>
                  </a>
                  <span className={`rounded px-2 py-0.5 ${k.counted ? "bg-emerald-900 text-emerald-300" : "bg-amber-950 text-amber-300"}`}>
                    {k.counted ? "Linked by them" : "Tracker label"}
                  </span>
                </div>
                <div className="mt-1 text-zinc-400">
                  Bought {money(k.bought)} · Sold {money(k.sold)} · Holds {fmt(k.holdingNow, 0)} ({pct(k.pctOfSupplyNow)})
                  {k.receivedByTransfer > 0 && <> · got {fmt(k.receivedByTransfer, 0)} by transfer</>}
                  {k.sentByTransfer > 0 && <> · sent out {fmt(k.sentByTransfer, 0)}</>}
                  {k.firstBuyTime && <> · first buy {new Date(k.firstBuyTime * 1000).toLocaleString()}</>}
                </div>
                <div className="mt-0.5">
                  <W a={k.wallet} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <p className="mt-4 text-xs text-zinc-500">
        {data.holders.count.toLocaleString()} holders{data.holders.complete ? "" : "+ (partial)"}. &quot;Insider&quot; only when the creator&apos;s wallet sent the
        buyer SOL before it bought. All on-chain facts, linked to proof. {data.cached && "Saved result (under 3 min old)."}
      </p>
    </div>
  );
}
