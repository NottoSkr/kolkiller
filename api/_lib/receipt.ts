// Pure math: turn raw transactions into trades and a receipt. No AI, no opinions, just numbers.
import type { HeliusTx } from "./helius.js";

export interface Trade {
  signature: string;
  time: number; // unix seconds
  wallet: string;
  side: "buy" | "sell";
  tokenAmount: number;
  solAmount: number; // SOL spent (buy) or received (sell); approximate, includes fees
}

export interface ReceiptStats {
  boughtBeforePost: boolean;
  firstBuyMinutesBeforePost: number | null;
  tokensBoughtBeforePost: number;
  solSpentBeforePost: number;
  avgEntrySolPerToken: number | null;
  soldAfterPost: boolean;
  firstSellMinutesAfterPost: number | null;
  tokensSoldAfterPost: number;
  solReceivedAfterPost: number;
  avgExitSolPerToken: number | null;
  pctOfPrePostBagSold: number | null; // 0..100
  hoursToSellThatMuch: number | null;
}

const LAMPORTS = 1_000_000_000;

/** Extract trades in `mint` for a set of wallets. Transfers between the KOL's own wallets cancel out. */
export function extractTrades(txs: HeliusTx[], mint: string, wallets: string[]): Trade[] {
  const own = new Set(wallets);
  const seen = new Set<string>();
  const trades: Trade[] = [];

  for (const tx of txs) {
    if (seen.has(tx.signature)) continue;
    seen.add(tx.signature);

    let tokenDelta = 0;
    let actor = "";
    for (const t of tx.tokenTransfers ?? []) {
      if (t.mint !== mint) continue;
      if (t.toUserAccount && own.has(t.toUserAccount)) { tokenDelta += t.tokenAmount; actor = t.toUserAccount; }
      if (t.fromUserAccount && own.has(t.fromUserAccount)) { tokenDelta -= t.tokenAmount; actor ||= t.fromUserAccount; }
    }
    if (Math.abs(tokenDelta) < 1e-9) continue;

    let lamports = 0;
    for (const a of tx.accountData ?? []) if (own.has(a.account)) lamports += a.nativeBalanceChange;

    trades.push({
      signature: tx.signature,
      time: tx.timestamp,
      wallet: actor,
      side: tokenDelta > 0 ? "buy" : "sell",
      tokenAmount: Math.abs(tokenDelta),
      solAmount: Math.abs(lamports) / LAMPORTS,
    });
  }
  return trades.sort((a, b) => a.time - b.time);
}

export function computeStats(trades: Trade[], postSec: number): ReceiptStats {
  const before = trades.filter((t) => t.time < postSec);
  const after = trades.filter((t) => t.time >= postSec);
  const buysBefore = before.filter((t) => t.side === "buy");
  const sellsBefore = before.filter((t) => t.side === "sell");
  const sellsAfter = after.filter((t) => t.side === "sell");

  const sum = (xs: Trade[], k: "tokenAmount" | "solAmount") => xs.reduce((s, t) => s + t[k], 0);
  const tokensBought = sum(buysBefore, "tokenAmount");
  const solSpent = sum(buysBefore, "solAmount");
  const bagAtPost = Math.max(0, tokensBought - sum(sellsBefore, "tokenAmount"));
  const tokensSold = sum(sellsAfter, "tokenAmount");
  const solReceived = sum(sellsAfter, "solAmount");

  const lastSell = sellsAfter.at(-1);
  return {
    boughtBeforePost: buysBefore.length > 0,
    firstBuyMinutesBeforePost: buysBefore.length ? Math.round((postSec - buysBefore[0].time) / 60) : null,
    tokensBoughtBeforePost: tokensBought,
    solSpentBeforePost: solSpent,
    avgEntrySolPerToken: tokensBought > 0 ? solSpent / tokensBought : null,
    soldAfterPost: sellsAfter.length > 0,
    firstSellMinutesAfterPost: sellsAfter.length ? Math.round((sellsAfter[0].time - postSec) / 60) : null,
    tokensSoldAfterPost: tokensSold,
    solReceivedAfterPost: solReceived,
    avgExitSolPerToken: tokensSold > 0 ? solReceived / tokensSold : null,
    pctOfPrePostBagSold: bagAtPost > 0 ? Math.min(100, (tokensSold / bagAtPost) * 100) : null,
    hoursToSellThatMuch: lastSell ? Math.round(((lastSell.time - postSec) / 3600) * 10) / 10 : null,
  };
}

/** Average SOL price paid by everyone else who bought in the first hour after the post. Best effort. */
export function followerEntry(mintTxs: HeliusTx[], mint: string, kolWallets: string[], postSec: number) {
  const own = new Set(kolWallets);
  let tokens = 0;
  let sol = 0;
  let buyers = 0;
  for (const tx of mintTxs) {
    if (tx.timestamp < postSec || tx.timestamp > postSec + 3600) continue;
    if (own.has(tx.feePayer)) continue;
    const got = (tx.tokenTransfers ?? [])
      .filter((t) => t.mint === mint && t.toUserAccount === tx.feePayer)
      .reduce((s, t) => s + t.tokenAmount, 0);
    const paid = -((tx.accountData ?? []).find((a) => a.account === tx.feePayer)?.nativeBalanceChange ?? 0) / LAMPORTS;
    if (got > 0 && paid > 0) { tokens += got; sol += paid; buyers++; }
  }
  return { buyers, avgEntrySolPerToken: tokens > 0 ? sol / tokens : null };
}
