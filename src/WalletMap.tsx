import type { WalletLink } from "./types";

const LABEL: Record<WalletLink["confidence"], { text: string; cls: string; hint: string }> = {
  "self-posted": { text: "Posted by them", cls: "bg-green-900 text-green-300", hint: "They shared this wallet themselves." },
  "public-attribution": { text: "Publicly tied", cls: "bg-sky-900 text-sky-300", hint: "Publicly and clearly linked to them." },
  "linked-account": {
    text: "Linked by them",
    cls: "bg-emerald-900 text-emerald-300",
    hint: "Their X account is linked to this wallet by the wallet's owner (e.g. on pump.fun).",
  },
  "tracker-label": {
    text: "Tracker label",
    cls: "bg-amber-950 text-amber-300",
    hint: "Labeled by a third-party tracker. Not confirmed by them. Not counted in receipts.",
  },
  "funding-link": {
    text: "Funding link only",
    cls: "bg-zinc-800 text-zinc-400",
    hint: "Only connected by funding. Not confirmed as theirs. Not counted in receipts.",
  },
};

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export default function WalletMap({ handle, wallets, name }: { handle: string; wallets: WalletLink[]; name?: string }) {
  if (!wallets.length) {
    return <p className="text-sm text-zinc-400">No wallets on file for @{handle} yet.</p>;
  }
  const order = ["self-posted", "linked-account", "public-attribution", "tracker-label", "funding-link"];
  const sorted = [...wallets].sort((a, b) => order.indexOf(a.confidence) - order.indexOf(b.confidence));
  return (
    <ul className="space-y-2">
      {name && <li className="text-sm font-semibold">{name} · @{handle}</li>}
      {sorted.map((w) => (
        <li key={w.address} className="rounded-lg border border-zinc-800 p-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <a className="font-mono hover:underline" href={`https://solscan.io/account/${w.address}`} target="_blank" rel="noreferrer">
              {short(w.address)}
            </a>
            <span className={`rounded px-2 py-0.5 ${LABEL[w.confidence].cls}`} title={LABEL[w.confidence].hint}>
              {LABEL[w.confidence].text}
            </span>
          </div>
          <div className="mt-1 text-zinc-500">
            {LABEL[w.confidence].hint}{" "}
            <a className="underline" href={w.sourceUrl} target="_blank" rel="noreferrer">
              Proof
            </a>
            {w.linkedTo && <> · linked to {short(w.linkedTo)}</>}
            {w.note && <> · {w.note}</>}
          </div>
        </li>
      ))}
    </ul>
  );
}
