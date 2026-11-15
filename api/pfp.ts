// GET /api/pfp?h=handle → redirects to the KOL's current X profile picture (via fxtwitter, free, no X API key).
// Saved 6h. 404 when there isn't one (the app then shows their initial).
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { resolveHandle } from "./_lib/wallets.js";
import { kv, k } from "./_lib/kv.js";

async function xAvatar(handle: string): Promise<string | null> {
  try {
    const r = await fetch(`https://api.fxtwitter.com/${handle}`, { headers: { accept: "application/json" } });
    if (!r.ok) return null;
    const j = (await r.json()) as { user?: { avatar_url?: string } };
    const u = j.user?.avatar_url;
    // "_normal" is 48px; "_400x400" is the full-size picture.
    return u ? u.replace("_normal.", "_400x400.") : null;
  } catch {
    return null;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const handle = resolveHandle(String(req.query.h ?? ""));
  if (!/^[a-z0-9_]{1,15}$/.test(handle)) return res.status(400).end();
  const key = k("pfp2", handle);
  let url = await kv<string | null>("GET", key).catch(() => null);
  if (url == null) {
    url = (await xAvatar(handle)) ?? "none";
    await kv("SET", key, url, "EX", 21600).catch(() => {});
  }
  if (url === "none") {
    res.setHeader("Cache-Control", "public, s-maxage=3600");
    return res.status(404).end();
  }
  res.setHeader("Cache-Control", "public, s-maxage=21600, max-age=3600");
  return res.redirect(302, url);
}
