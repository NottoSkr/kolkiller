import type { Quote, ReceiptResponse, Trade } from "./types";
import { CoinIcon } from "./CoinIcon";
import WalletMap from "./WalletMap";

const fmt = (n: number, d = 2) => n.toLocaleString(undefined, { maximumFractionDigits: d });
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/** Average price per token, in whatever they actually paid with. */
function avgPrice(q: Quote | null): string {
  if (!q || q.tokens <= 0) return "–";
  const hasSol = q.sol > 0.0005, hasUsd = q.usd > 0.05;
  if (hasSol && !hasUsd) return `${(q.sol / q.tokens).toPrecision(3)} SOL`;
  if (hasUsd && !hasSol) return `$${(q.usd / q.tokens).toPrecision(3)}`;
  if (hasSol && hasUsd) return `${fmt(q.sol, 3)} SOL + $${fmt(q.usd)} total (mixed)`;
  return "–";
}

function total(q: Quote | null): string {
  if (!q) return "–";
  const parts = [q.sol > 0.0005 && `${fmt(q.sol, 3)} SOL`, q.usd > 0.05 && `$${fmt(q.usd)}`].filter(Boolean);
  return parts.length ? parts.join(" + ") : "–";
}

const mins = (m: number) => (m >= 1440 ? `${fmt(m / 1440, 1)} days` : m >= 60 ? `${fmt(m / 60, 1)} hours` : `${m} min`);

const SIDE: Record<Trade["side"], { text: string; cls: string }> = {
  buy: { text: "BUY", cls: "text-green-400" },
  sell: { text: "SELL", cls: "text-red-400" },
  transfer_in: { text: "IN", cls: "text-zinc-400" },
  transfer_out: { text: "OUT", cls: "text-amber-400" },
};

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-zinc-800 py-2 text-sm last:border-0">
      <span className="text-zinc-400">{label}</span>
      <span className="text-right font-semibold">{value}</span>
    </div>
  );
}

export default function ReceiptCard({ data, onPickCoin }: { data: ReceiptResponse; onPickCoin?: (mint: string) => void }) {
  const { post, stats } = data;
  const postTime = new Date(post.postTimeMs).toLocaleString();
  const map = data.walletMap ?? [];

  if (data.status === "no_verified_wallets") {
    return (
      <div className="receipt mt-6 rounded-xl p-4 text-sm">
        <p className="font-semibold">@{post.handle} has no confirmed wallets on file yet.</p>
        <p className="mt-1 text-zinc-400">Post time (read from the link): {postTime}</p>
        <p className="mt-2 text-zinc-400">
          Receipts only use wallets the person posted themselves or that are publicly tied to them, so a receipt never lands on the wrong wallet.
        </p>
        {map.length > 0 && (
          <div className="mt-3">
            <WalletMap handle={post.handle} wallets={map} />
          </div>
        )}
      </div>
    );
  }

  if (data.status === "pick_token") {
    const coins = data.coins ?? [];
    return (
      <div className="receipt mt-6 rounded-xl p-4 text-sm">
        <p className="font-semibold">Coins @{post.handle}&apos;s confirmed wallets traded around this post</p>
        <p className="mt-1 text-xs text-zinc-500">From 6h before the post ({postTime}) to {data.hours}h after. Pick one for the full receipt.</p>
        {coins.length === 0 ? (
          <p className="mt-3 text-zinc-400">No buys or sells found in that window.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {coins.map((c) => (
              <li key={c.mint}>
                <button
                  onClick={() => onPickCoin?.(c.mint)}
                  className="flex w-full items-center justify-between rounded-lg border border-zinc-800 px-3 py-2 text-left hover:bg-zinc-800"
                >
                  <span className="flex items-center gap-2">
                    <CoinIcon mint={c.mint} label={c.symbol} size={26} />
                    <b>{c.symbol || short(c.mint)}</b> <span className="text-zinc-500">{c.name}</span>
                  </span>
                  <span className="text-xs text-zinc-400">
                    {c.buysBefore > 0 && <span className="text-green-400">{c.buysBefore} buy{c.buysBefore > 1 ? "s" : ""} before · </span>}
                    {c.sellsAfter > 0 && <span className="text-red-400">{c.sellsAfter} sell{c.sellsAfter > 1 ? "s" : ""} after · </span>}
                    {c.trades} trades
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  const share = `${window.location.origin}/r/${post.postId}-${data.ca}-${data.hours ?? 24}`;
  const sym = data.coin?.symbol ? `$${data.coin.symbol}` : "the coin";
  const facts = !stats
    ? ""
    : [
        stats.boughtBeforePost && stats.firstBuyMinutesBeforePost != null ? `bought ${mins(stats.firstBuyMinutesBeforePost)} before the post` : stats.heldAtPost > 0 ? "already holding at post time" : "no buys before the post",
        stats.soldAfterPost
          ? `sold ${stats.pctOfHoldingsSold != null ? `${fmt(stats.pctOfHoldingsSold, 0)}%` : "some"}${stats.hoursToSellThatMuch != null ? ` within ${stats.hoursToSellThatMuch}h` : ""}`
          : `no sells in ${data.hours ?? 24}h`,
      ].join(", ");
  const tweet = `🧾 @${post.handle} on ${sym}: ${facts}. On-chain receipt:`;

  return (
    <div className="receipt mt-6 rounded-xl p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-black">🧾 @{post.handle}</h2>
        <span className="text-xs text-zinc-500">Post: {postTime}</span>
      </div>
      <p className="mt-1 font-mono text-xs text-zinc-500">
        CA {short(data.ca)} · buys checked {data.lookbackDays ?? 30}d before · sells checked {data.hours}h after
      </p>

      {stats && (
        <div className="mt-3">
          <Row label="Held at post time" value={`${fmt(stats.heldAtPost, 0)} tokens`} />
          <Row
            label="Bought before post"
            value={stats.boughtBeforePost ? `Yes, first buy ${mins(stats.firstBuyMinutesBeforePost!)} before` : "No buys in the look-back window"}
          />
          <Row label="Paid before post" value={total(stats.entry)} />
          <Row label="Avg entry per token" value={avgPrice(stats.entry)} />
          <Row
            label="Sold after post"
            value={
              stats.soldAfterPost
                ? `${stats.pctOfHoldingsSold != null ? `${fmt(stats.pctOfHoldingsSold, 0)}% of holdings` : `${fmt(stats.exit!.tokens, 0)} tokens`}${
                    stats.hoursToSellThatMuch != null ? ` within ${stats.hoursToSellThatMuch}h` : ""
                  }`
                : "No sells in the window"
            }
          />
          {stats.firstSellMinutesAfterPost != null && <Row label="First sell after post" value={mins(stats.firstSellMinutesAfterPost)} />}
          <Row label="Received from sells" value={total(stats.exit)} />
          <Row label="Avg exit per token" value={avgPrice(stats.exit)} />
          {stats.movedOutAfterPost > 0 && (
            <Row label="Moved to other wallets after post" value={`${fmt(stats.movedOutAfterPost, 0)} tokens`} />
          )}
        </div>
      )}

      {data.trades.length > 0 && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-zinc-400">All {data.trades.length} transactions</summary>
          <ul className="mt-2 space-y-1 font-mono">
            {data.trades.map((t) => (
              <li key={t.signature}>
                <a className="hover:underline" href={`https://solscan.io/tx/${t.signature}`} target="_blank" rel="noreferrer">
                  <span className={SIDE[t.side].cls}>{SIDE[t.side].text}</span> {fmt(t.tokenAmount, 0)}
                  {t.sol > 0.0005 && ` · ${fmt(t.sol, 3)} SOL`}
                  {t.usd > 0.05 && ` · $${fmt(t.usd)}`} · {new Date(t.time * 1000).toLocaleString()}
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}

      <details className="mt-3 text-xs">
        <summary className="cursor-pointer text-zinc-400">Wallets and proof</summary>
        <div className="mt-2">
          <WalletMap handle={post.handle} wallets={map.length ? map : data.wallets} />
        </div>
      </details>

      <p className="mt-3 text-xs text-zinc-500">
        Prices exclude network fees. Only wallets marked "Posted by them", "Linked by them" or "Publicly tied" are counted. These are on-chain facts, not a judgment of intent.
      </p>

      <div className="mt-4 flex gap-2">
        <button className="flex-1 rounded-xl border-2 border-zinc-400 py-2 text-sm font-semibold" onClick={() => navigator.clipboard.writeText(share)}>
          Copy link
        </button>
        <a
          className="btn-sticker flex-1 py-2 text-center text-sm"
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
