// GET /api/coinimg?mint=...&src=jup|helius → redirects to the coin's image.
// Default: Jupiter's token list icon (same art Jupiter shows). src=helius: on-chain metadata image via Helius DAS.
// The app asks for jup first and falls back to helius if that image doesn't load.
// Saved 24h. 404 when the coin has no image (the app then shows its first letter).
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { rpc } from "./_lib/solana.js";
import { isAddress } from "./_lib/b58.js";
import { kv, k } from "./_lib/kv.js";

async function jupIcon(mint: string): Promise<string | null | undefined> {
  const key = process.env.JUPITER_API_KEY;
  const url = key
    ? `https://api.jup.ag/tokens/v2/search?query=${mint}`
    : `https://lite-api.jup.ag/tokens/v2/search?query=${mint}`;
  try {
    const r = await fetch(url, { headers: key ? { "x-api-key": key } : {} });
    if (!r.ok) return undefined;
    const list = (await r.json()) as { id: string; icon?: string }[];
    return list.find((t) => t.id === mint)?.icon ?? null;
  } catch {
    return undefined;
  }
}

interface Asset {
  content?: { links?: { image?: string }; files?: { uri?: string; cdn_uri?: string; mime?: string }[] };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const mint = String(req.query.mint ?? "").trim();
  if (!isAddress(mint)) return res.status(400).end();
  const src = req.query.src === "helius" ? "helius" : "jup";
  const key = k(`coinimg2:${src}`, mint);
  let url = await kv<string | null>("GET", key).catch(() => null);
  if (url == null && src === "jup") {
    const got = await jupIcon(mint);
    if (got === undefined) {
      res.setHeader("Cache-Control", "public, s-maxage=120");
      return res.status(404).end();
    }
    url = got ?? "none";
    await kv("SET", key, url, "EX", url === "none" ? 3600 : 86400).catch(() => {});
  }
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
