// GET /api/kols → compact list of every KOL on the map, for type-ahead suggestions.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { allKolWallets, CONFIRMED } from "./_lib/wallets.js";

export default function handler(_req: VercelRequest, res: VercelResponse) {
  const by = new Map<string, { h: string; n: string; proven: boolean }>();
  for (const k of allKolWallets()) {
    const e = by.get(k.handle) ?? { h: k.handle, n: k.name ?? k.handle, proven: false };
    if (CONFIRMED.includes(k.wallet.confidence)) e.proven = true;
    by.set(k.handle, e);
  }
  res.setHeader("Cache-Control", "public, s-maxage=600");
  return res.status(200).json([...by.values()]);
}
