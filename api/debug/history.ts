// TEMPORARY diagnostic (remove after testing).
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { walletHistory, type RawTx } from "../_lib/history.js";
import { extractTrades, balanceAfter } from "../_lib/receipt.js";
import { rpc } from "../_lib/solana.js";

const keyOf = (k: { pubkey: string } | string) => (typeof k === "string" ? k : k.pubkey);
const SKIP = new Set(["So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!process.env.DEBUG_KEY || req.query.key !== process.env.DEBUG_KEY) return res.status(404).end();
  try {
    if (req.query.discover) {
      // Recent txs through a program; return (fee payer, token it traded) pairs.
      const r = await rpc<{ data: RawTx[] }>("getTransactionsForAddress", [
        String(req.query.discover),
        { transactionDetails: "full", encoding: "jsonParsed", maxSupportedTransactionVersion: 0, sortOrder: "desc", limit: 30, commitment: "finalized" },
      ]);
      const pairs = r.data.flatMap((t) => {
        const payer = keyOf(t.transaction.message.accountKeys[0]);
        const mints = new Set((t.meta?.postTokenBalances ?? []).filter((b) => b.owner === payer && !SKIP.has(b.mint)).map((b) => b.mint));
        return [...mints].map((mint) => ({ payer, mint, sig: t.transaction.signatures[0] }));
      });
      return res.status(200).json({ pairs: pairs.slice(0, 8) });
    }
    const address = String(req.query.address), mint = String(req.query.mint);
    const [withMint, noMint] = await Promise.all([
      walletHistory(address, { mint, sort: "desc", limit: 100, maxPages: 1 }),
      walletHistory(address, { sort: "desc", limit: 100, maxPages: 1 }),
    ]);
    const touching = (txs: RawTx[]) => txs.filter((t) => JSON.stringify(t.meta ?? {}).includes(mint)).length;
    const trades = extractTrades(withMint, mint, [address]);
    // Consistency: net of trades should equal balance change from oldest to newest fetched tx.
    const asc = [...withMint].reverse();
    const net = trades.reduce((s, t) => s + (t.side === "buy" || t.side === "transfer_in" ? t.tokenAmount : -t.tokenAmount), 0);
    return res.status(200).json({
      withMint: { count: withMint.length, touching: touching(withMint) },
      noMint: { count: noMint.length, touching: touching(noMint) },
      trades: trades.slice(-6),
      check: asc.length ? { balanceAfterNewest: balanceAfter(asc[asc.length - 1], mint, new Set([address])), balanceAfterOldest: balanceAfter(asc[0], mint, new Set([address])), netOfTradesIncludingOldest: net } : null,
      sampleRaw: withMint[0] ? { sig: withMint[0].transaction.signatures[0], fee: withMint[0].meta?.fee, pre: withMint[0].meta?.preTokenBalances?.filter((b) => b.owner === address), post: withMint[0].meta?.postTokenBalances?.filter((b) => b.owner === address), lamports: withMint[0].transaction.message.accountKeys.map((k, i) => keyOf(k) === address ? [withMint[0].meta?.preBalances[i], withMint[0].meta?.postBalances[i]] : null).filter(Boolean) } : null,
    });
  } catch (e) {
    return res.status(200).json({ error: (e as Error).message });
  }
}
