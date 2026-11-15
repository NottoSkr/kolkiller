// GET /api/kol?handle=somekol → the KOL's wallet-link map with proof links.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { kolProfile } from "./_lib/wallets.js";
import { sendError, UserError } from "./_lib/http.js";

export default function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const handle = String(req.query.handle ?? "").trim().replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9_]{1,15}$/.test(handle)) throw new UserError("Enter an X handle, like @somekol.");
    const profile = kolProfile(handle);
    res.setHeader("Cache-Control", "public, s-maxage=300");
    return res.status(200).json(profile ?? { handle, wallets: [] });
  } catch (e) {
    return sendError(res, e);
  }
}
