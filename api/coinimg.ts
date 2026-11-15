// GET /api/coinimg?mint=... → redirects to the coin's image (Helius DAS getAsset; Helius CDN copy when available).
// Saved 24h. 404 when the coin has no image (the app then shows its first letter).
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { rpc } from "./_lib/solana.js";
import { isAddress } from "./_lib/b58.js";
import { kv, k } from "./_lib/kv.js";

interface Asset {
  content?: { links?: { image?: string }; files?: { uri?: string; cdn_uri?: string; mime?: string }[] };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const mint = String(req.query.mint ?? "").trim();
  if (!isAddress(mint)) return res.status(400).end();
  const key = k("coinimg1", mint);
  let url = await kv<string | null>("GET", key).catch(() => null);
  if (url == null) {
    try {
      const a = await rpc<Asset>("getAsset", { id: mint });
      const f = a.content?.files?.find((x) => x.cdn_uri || x.uri);
      url = f?.cdn_uri || a.content?.links?.image || f?.uri || "none";
      await kv("SET", key, url, "EX", 86400).catch(() => {});
    } catch {
      // Lookup failed: don't remember the miss for long.
      res.setHeader("Cache-Control", "public, s-maxage=120");
      return res.status(404).end();
    }
  }
  if (url === "none" || !/^https?:\/\//.test(url)) {
    res.setHeader("Cache-Control", "public, s-maxage=3600");
    return res.status(404).end();
  }
  res.setHeader("Cache-Control", "public, s-maxage=86400, max-age=86400");
  return res.redirect(302, url);
}
