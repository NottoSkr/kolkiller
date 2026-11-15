// GET /api/pfp?h=handle → redirects to the KOL's pump.fun profile picture.
// Only from a pump.fun profile that links this X handle (or a wallet they posted themselves),
// so we never show someone else's picture. Saved 12h. 404 when there isn't one.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { kolProfile, resolveHandle, CONFIRMED } from "./_lib/wallets.js";
import { kv, k } from "./_lib/kv.js";

async function pumpUser(wallet: string): Promise<{ profile_image?: string; x_username?: string | null } | null> {
  try {
    const r = await fetch(`https://frontend-api-v3.pump.fun/users/${wallet}`, { headers: { accept: "application/json" } });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const handle = resolveHandle(String(req.query.h ?? ""));
  if (!/^[a-z0-9_]{1,15}$/.test(handle)) return res.status(400).end();
  const key = k("pfp1", handle);
  let url = await kv<string | null>("GET", key).catch(() => null);
  if (url == null) {
    url = "none";
    const wallets = (kolProfile(handle)?.wallets ?? [])
      .filter((w) => CONFIRMED.includes(w.confidence))
      .sort((a) => (a.confidence === "linked-account" ? -1 : 1))
      .slice(0, 3);
    for (const w of wallets) {
      const u = await pumpUser(w.address);
      const linked = u?.x_username?.toLowerCase() === handle;
      if (u?.profile_image && (linked || w.confidence === "self-posted")) {
        url = u.profile_image;
        break;
      }
    }
    await kv("SET", key, url, "EX", 43200).catch(() => {});
  }
  if (url === "none") {
    res.setHeader("Cache-Control", "public, s-maxage=3600");
    return res.status(404).end();
  }
  res.setHeader("Cache-Control", "public, s-maxage=21600, max-age=3600");
  return res.redirect(302, url);
}
