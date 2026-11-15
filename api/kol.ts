// GET /api/kol?handle=somekol → the KOL's wallet-link map with proof links.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { kolProfile } from "./_lib/wallets.js";
import { sendError, UserError } from "./_lib/http.js";
import { holdingsOf } from "./_lib/holdings.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const handle = String(req.query.handle ?? "").trim().replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9_]{1,15}$/.test(handle)) throw new UserError("Enter an X handle, like @somekol.");
    const profile = kolProfile(handle);
    if (!profile) return res.status(200).json({ handle, wallets: [] });
    // Current holdings per wallet (biggest share of supply first). Cached at the edge for 2 minutes.
    const wallets = await Promise.all(
      profile.wallets
        .filter((w) => w.confidence !== "funding-link")
        .map(async (w) => ({
          ...w,
          holdings: (await holdingsOf(w.address).catch(() => [])).filter((h) => (h.pctOfSupply ?? 0) >= 0.01 || (h.valueUsd ?? 0) >= 10).slice(0, 25),
        })),
    );
    res.setHeader("Cache-Control", "public, s-maxage=120");
    return res.status(200).json({ ...profile, wallets: [...wallets, ...profile.wallets.filter((w) => w.confidence === "funding-link")] });
  } catch (e) {
    return sendError(res, e);
  }
}
