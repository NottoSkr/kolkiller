// GET /api/scorecard?handle=x → the KOL's receipts so far and the totals. Facts only.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { resolveHandle } from "./_lib/wallets.js";
import { scorecard } from "./_lib/scorecard.js";
import { sendError, UserError } from "./_lib/http.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const handle = resolveHandle(String(req.query.handle ?? ""));
    if (!/^[a-z0-9_]{1,15}$/.test(handle)) throw new UserError("Enter an X handle.");
    res.setHeader("Cache-Control", "public, s-maxage=60");
    return res.status(200).json(await scorecard(handle));
  } catch (e) {
    return sendError(res, e);
  }
}
