// GET /api/pfp?h=handle → redirects to the KOL's current X profile picture (via fxtwitter, free, no X API key).
// Saved 6h. 404 when there isn't one (the app then shows their initial).
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { resolveHandle } from "./_lib/wallets.js";
import { kv, k } from "./_lib/kv.js";

/** Current X picture. undefined = lookup failed (try again soon); null = account has none / doesn't exist. */
async function xAvatar(handle: string): Promise<string | null | undefined> {
  try {
    const r = await fetch(`https://api.fxtwitter.com/${handle}`, { headers: { accept: "application/json" } });
    if (r.status === 404) return null;
    if (!r.ok) return undefined;
    const j = (await r.json()) as { user?: { avatar_url?: string } };
    const u = j.user?.avatar_url;
    // "_normal" is 48px; "_400x400" is the full-size picture.
    return u ? u.replace("_normal.", "_400x400.") : null;
  } catch {
    return undefined;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const handle = resolveHandle(String(req.query.h ?? ""));
  if (!/^[a-z0-9_]{1,15}$/.test(handle)) return res.status(400).end();
  const key = k("pfp3", handle);
  let url = await kv<string | null>("GET", key).catch(() => null);
  if (url == null) {
    const got = await xAvatar(handle);
    if (got === undefined) {
      // fxtwitter hiccup: send the backup service's picture, remember nothing.
      res.setHeader("Cache-Control", "public, s-maxage=300");
      return res.redirect(302, `https://unavatar.io/x/${handle}`);
    }
    url = got ?? "none";
    await kv("SET", key, url, "EX", url === "none" ? 3600 : 21600).catch(() => {});
  }
  if (url === "none") {
    res.setHeader("Cache-Control", "public, s-maxage=600");
    return res.status(404).end();
  }
  res.setHeader("Cache-Control", "public, s-maxage=21600, max-age=3600");
  return res.redirect(302, url);
}
