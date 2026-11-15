import type { ReceiptResponse } from "./types";

const fmt = (n: number, d = 2) => n.toLocaleString(undefined, { maximumFractionDigits: d });
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const sol = (n: number | null) => (n == null ? "–" : `${n.toPrecision(3)} SOL`);

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-zinc-800 py-2 text-sm last:border-0">
      <span className="text-zinc-400">{label}</span>
      <span className="text-right font-semibold">{value}</span>
    </div>
  );
}

export default function ReceiptCard({ data }: { data: ReceiptResponse }) {
  const { post, stats } = data;
  const postTime = new Date(post.postTimeMs).toLocaleString();

  if (data.status === "no_verified_wallets") {
    return (
      <div className="mt-6 rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-sm">
        <p className="font-semibold">@{post.handle} has no verified wallets on file yet.</p>
        <p className="mt-1 text-zinc-400">Post time read from the link: {postTime}</p>
        <p className="mt-2 text-zinc-400">
          We only use wallets the KOL posted themselves or that are publicly attributed, so a receipt is never pinned on the wrong wallet.
        </p>
      </div>
    );
  }

  const share = window.location.href;
  const tweet = `Receipt for @${post.handle}'s call 🧾`;

  return (
    <div className="mt-6 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-black">🧾 @{post.handle}</h2>
        <span className="text-xs text-zinc-500">Post: {postTime}</span>
      </div>
      <p className="mt-1 font-mono text-xs text-zinc-500">CA {short(data.ca)} · window ±{data.hours}h</p>

      {stats && (
        <div className="mt-3">
          <Row
            label="Bought before post"
            value={stats.boughtBeforePost ? `Yes, first buy ${stats.firstBuyMinutesBeforePost} min before` : "No buys found in window"}
          />
          <Row label="SOL spent before post" value={sol(stats.solSpentBeforePost || null)} />
          <Row
            label="Sold after post"
            value={
              stats.soldAfterPost
                ? `${stats.pctOfPrePostBagSold != null ? fmt(stats.pctOfPrePostBagSold, 0) + "% of bag" : fmt(stats.tokensSoldAfterPost, 0) + " tokens"}${stats.hoursToSellThatMuch != null ? ` within ${stats.hoursToSellThatMuch}h` : ""}`
                : "No sells found in window"
            }
          />
          {stats.firstSellMinutesAfterPost != null && (
            <Row label="First sell after post" value={`${stats.firstSellMinutesAfterPost} min`} />
          )}
          <Row label="KOL avg entry (per token)" value={sol(stats.avgEntrySolPerToken)} />
          <Row label="KOL avg exit (per token)" value={sol(stats.avgExitSolPerToken)} />
          <Row
            label="Followers' avg entry, 1h after post"
            value={data.followers?.avgEntrySolPerToken != null ? `${sol(data.followers.avgEntrySolPerToken)} (${data.followers.buyers} buys)` : "Not available yet"}
          />
        </div>
      )}

      {data.trades.length > 0 && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-zinc-400">All {data.trades.length} trades</summary>
          <ul className="mt-2 space-y-1 font-mono">
            {data.trades.map((t) => (
              <li key={t.signature}>
                <a className="hover:underline" href={`https://solscan.io/tx/${t.signature}`} target="_blank" rel="noreferrer">
                  <span className={t.side === "buy" ? "text-green-400" : "text-red-400"}>{t.side.toUpperCase()}</span>{" "}
                  {fmt(t.tokenAmount, 0)} · {fmt(t.solAmount, 3)} SOL · {new Date(t.time * 1000).toLocaleString()}
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="mt-3 text-xs text-zinc-500">
        Wallets used:{" "}
        {data.wallets.map((w) => (
          <a key={w.address} className="mr-2 underline" href={w.sourceUrl} target="_blank" rel="noreferrer">
            {short(w.address)} ({w.source})
          </a>
        ))}
      </div>

      <div className="mt-4 flex gap-2">
        <button
          className="flex-1 rounded-lg bg-zinc-800 py-2 text-sm font-semibold"
          onClick={() => navigator.clipboard.writeText(share)}
        >
          Copy link
        </button>
        <a
          className="flex-1 rounded-lg bg-zinc-100 py-2 text-center text-sm font-semibold text-zinc-900"
          href={`https://x.com/intent/post?text=${encodeURIComponent(tweet)}&url=${encodeURIComponent(share)}`}
          target="_blank"
          rel="noreferrer"
        >
          Post on X
        </a>
      </div>
    </div>
  );
}
