// Backup: claim a payment by its transaction signature (if submit timed out but the payment landed).
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { body, requireWallet, sendError, UserError } from "../_lib/http.js";
import { creditPayment } from "../_lib/credit.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== "POST") throw new UserError("POST only", 405);
    const wallet = await requireWallet(req);
    const { signature = "" } = body<{ signature?: string }>(req);
    const paidUntil = await creditPayment(signature.trim(), wallet);
    return res.status(200).json({ paidUntil, signature });
  } catch (e) {
    return sendError(res, e);
  }
}
