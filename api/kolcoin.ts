// GET /api/kolcoin?wallet=<KOL wallet>&mint=<coin> → full history of that wallet in that coin. Saved 5 min.
// Limited to wallets on the KOL map (keeps API costs bounded).
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { coinHistory } from "./_lib/coinhistory.js";
import { allKolWallets } from "./_lib/wallets.js";
import { kv, k } from "./_lib/kv.js";
import { sendError, UserError } from "./_lib/http.js";
import { isAddress } from "./_lib/b58.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const wallet = String(req.query.wallet ?? "").trim();
    const mint = String(req.query.mint ?? "").trim();
    if (!isAddress(wallet) || !isAddress(mint)) throw new UserError("Bad wallet or coin address.");
    if (!allKolWallets().some((w) => w.wallet.address === wallet)) throw new UserError("That wallet isn't on the KOL map.", 404);
    const key = k("kolcoin2", wallet, mint);
    const saved = await kv<string | null>("GET", key).catch(() => null);
    if (saved) return res.status(200).json({ ...JSON.parse(saved), cached: true });
    const h = await coinHistory(wallet, mint);
    await kv("SET", key, JSON.stringify(h), "EX", 300).catch(() => {});
    return res.status(200).json(h);
  } catch (e) {
    return sendError(res, e);
  }
}
