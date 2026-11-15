// Pure math: turn raw transactions into trades and a receipt. No AI, no opinions, just numbers.
//
// Each trade is read from the wallet's balance changes (before vs after the transaction):
//  - token amount = change in the target token across the KOL's verified wallets
//  - quote = change in SOL (+wrapped SOL) and in stablecoins (USDC/USDT)
//  - network fees and token-account rent are added back so they don't distort the price
// Moving tokens between the KOL's own wallets cancels out. Tokens arriving with no SOL/stablecoin
// paid (or leaving with none received) are labeled transfers, not buys or sells.
import type { RawTx, TokenBal } from "./history.js";

const WSOL = "So11111111111111111111111111111111111111112";
const STABLES = new Set([
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);
const TOKEN_ACCOUNT_RENT_SOL = 0.00203928;

export type Side = "buy" | "sell" | "transfer_in" | "transfer_out";

export interface Trade {
  signature: string;
  time: number; // unix seconds
  side: Side;
  tokenAmount: number;
  sol: number; // SOL paid (buy) or received (sell), fees excluded
  usd: number; // stablecoins paid or received
}

export interface Quote {
  tokens: number;
  sol: number;
  usd: number;
}

export interface ReceiptStats {
  heldAtPost: number; // tokens in verified wallets right before the post
  boughtBeforePost: boolean;
  firstBuyMinutesBeforePost: number | null;
  entry: Quote | null; // buys in the look-back window before the post
  soldAfterPost: boolean;
  firstSellMinutesAfterPost: number | null;
  exit: Quote | null; // sells in the window after the post
  pctOfHoldingsSold: number | null; // of what they held at post time
  hoursToSellThatMuch: number | null;
  movedOutAfterPost: number; // tokens sent to wallets not on the verified list
}

const amt = (b: TokenBal) => Number(b.uiTokenAmount.amount) / 10 ** b.uiTokenAmount.decimals;
const keyOf = (k: { pubkey: string } | string) => (typeof k === "string" ? k : k.pubkey);

/** Token balance in `mint` held by `wallets` after this transaction. */
export function balanceAfter(tx: RawTx, mint: string, wallets: Set<string>): number {
  return (tx.meta?.postTokenBalances ?? [])
    .filter((b) => b.mint === mint && b.owner && wallets.has(b.owner))
    .reduce((s, b) => s + amt(b), 0);
}

export function extractTrades(txs: RawTx[], mint: string, wallets: string[]): Trade[] {
  const own = new Set(wallets);
  const seen = new Set<string>();
  const trades: Trade[] = [];

  for (const tx of txs) {
    const sig = tx.transaction.signatures[0];
    if (!tx.meta || tx.meta.err || !tx.blockTime || seen.has(sig)) continue;
    seen.add(sig);

    const pre = new Map((tx.meta.preTokenBalances ?? []).map((b) => [b.accountIndex, b]));
    const post = new Map((tx.meta.postTokenBalances ?? []).map((b) => [b.accountIndex, b]));
    let tok = 0, wsol = 0, stable = 0, rentAdj = 0;
    for (const idx of new Set([...pre.keys(), ...post.keys()])) {
      const p = pre.get(idx), q = post.get(idx);
      const b = (q ?? p)!;
      if (!b.owner || !own.has(b.owner)) continue;
      const d = (q ? amt(q) : 0) - (p ? amt(p) : 0);
      if (b.mint === mint) tok += d;
      else if (b.mint === WSOL) wsol += d;
      else if (STABLES.has(b.mint)) stable += d;
      if (!p && q) rentAdj += TOKEN_ACCOUNT_RENT_SOL; // account opened: rent isn't a price
      if (p && !q) rentAdj -= TOKEN_ACCOUNT_RENT_SOL; // account closed: rent refund isn't a price
    }
    if (Math.abs(tok) < 1e-12) continue;

    const keys = tx.transaction.message.accountKeys.map(keyOf);
    let lamports = 0;
    keys.forEach((k, i) => {
      if (own.has(k)) lamports += (tx.meta!.postBalances[i] ?? 0) - (tx.meta!.preBalances[i] ?? 0);
    });
    if (own.has(keys[0])) lamports += tx.meta.fee; // network fee isn't a price

    const solDelta = lamports / 1e9 + wsol + rentAdj;
    const isIn = tok > 0;
    // A buy needs SOL/stables to actually leave the wallet; a sell needs them to come in.
    const paid = solDelta < -0.0005 || stable < -0.05;
    const received = solDelta > 0.0005 || stable > 0.05;
    trades.push({
      signature: sig,
      time: tx.blockTime,
      side: isIn ? (paid ? "buy" : "transfer_in") : received ? "sell" : "transfer_out",
      tokenAmount: Math.abs(tok),
      sol: Math.max(0, isIn ? -solDelta : solDelta),
      usd: Math.max(0, isIn ? -stable : stable),
    });
  }
  return trades.sort((a, b) => a.time - b.time);
}

const sumQuote = (xs: Trade[]): Quote | null =>
  xs.length ? xs.reduce((q, t) => ({ tokens: q.tokens + t.tokenAmount, sol: q.sol + t.sol, usd: q.usd + t.usd }), { tokens: 0, sol: 0, usd: 0 }) : null;

export function computeStats(trades: Trade[], postSec: number, heldAtPost: number): ReceiptStats {
  const buysBefore = trades.filter((t) => t.time < postSec && t.side === "buy");
  const sellsAfter = trades.filter((t) => t.time >= postSec && t.side === "sell");
  const movedOut = trades.filter((t) => t.time >= postSec && t.side === "transfer_out");
  const exit = sumQuote(sellsAfter);
  const lastSell = sellsAfter.at(-1);
  return {
    heldAtPost,
    boughtBeforePost: buysBefore.length > 0,
    firstBuyMinutesBeforePost: buysBefore.length ? Math.round((postSec - buysBefore[0].time) / 60) : null,
    entry: sumQuote(buysBefore),
    soldAfterPost: sellsAfter.length > 0,
    firstSellMinutesAfterPost: sellsAfter.length ? Math.round((sellsAfter[0].time - postSec) / 60) : null,
    exit,
    pctOfHoldingsSold: heldAtPost > 0 && exit ? Math.min(100, (exit.tokens / heldAtPost) * 100) : null,
    hoursToSellThatMuch: lastSell ? Math.round(((lastSell.time - postSec) / 3600) * 10) / 10 : null,
    movedOutAfterPost: movedOut.reduce((s, t) => s + t.tokenAmount, 0),
  };
}
