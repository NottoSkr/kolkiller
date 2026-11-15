// GET /api/kols → compact list of every KOL on the map, for type-ahead suggestions.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { allKolWallets, CONFIRMED, ALIASES, MANUAL_KOLS } from "./_lib/wallets.js";

export default function handler(_req: VercelRequest, res: VercelResponse) {
  const by = new Map<string, { h: string; n: string; proven: boolean; a?: string[] }>();
  for (const k of allKolWallets()) {
    const e = by.get(k.handle) ?? { h: k.handle, n: k.name ?? k.handle, proven: false };
    if (CONFIRMED.includes(k.wallet.confidence)) e.proven = true;
    by.set(k.handle, e);
  }
  for (const [h, p] of Object.entries(MANUAL_KOLS)) if (!by.has(h)) by.set(h, { h, n: p.name ?? h, proven: false });
  const aliases: Record<string, string[]> = {};
  for (const [a, h] of Object.entries(ALIASES)) (aliases[h] ??= []).push(a);
  res.setHeader("Cache-Control", "public, s-maxage=600");
  return res.status(200).json([...by.values()].map((e) => ({ ...e, a: aliases[e.h] ?? [] })));
}
