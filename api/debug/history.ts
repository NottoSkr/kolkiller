// TEMPORARY diagnostic (remove after testing): checks getTransactionsForAddress access and the mint filter.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { walletHistory } from "../_lib/history.js";
import { extractTrades } from "../_lib/receipt.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!process.env.DEBUG_KEY || req.query.key !== process.env.DEBUG_KEY) return res.status(404).end();
  const address = String(req.query.address ?? "");
  const mint = String(req.query.mint ?? "");
  const run = async (m?: string) => {
    try {
      const txs = await walletHistory(address, { mint: m, sort: "desc", limit: 100, maxPages: 1 });
      const touching = txs.filter((t) => JSON.stringify(t.meta?.postTokenBalances ?? []).includes(mint) || JSON.stringify(t.meta?.preTokenBalances ?? []).includes(mint));
      return { count: txs.length, touchingMint: touching.length, trades: mint ? extractTrades(txs, mint, [address]).slice(0, 5) : [] };
    } catch (e) {
      return { error: (e as Error).message };
    }
  };
  const [withMint, noMint] = await Promise.all([run(mint || undefined), run()]);
  return res.status(200).json({ withMint, noMint });
}
