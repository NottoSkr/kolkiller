// Sends the wallet-signed payment, waits for confirmation, verifies it on-chain, and unlocks 30 days.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { paywallOn } from "../_lib/access.js";
import { body, requireWallet, sendError, UserError } from "../_lib/http.js";
import { sendSigned, waitConfirmed } from "../_lib/solana.js";
import { creditPayment } from "../_lib/credit.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== "POST") throw new UserError("POST only", 405);
    if (!paywallOn()) throw new UserError("Payments are paused right now. Lookups are free.", 403, "paused");
    const wallet = await requireWallet(req);
    const { tx = "" } = body<{ tx?: string }>(req);

    const signature = await sendSigned(tx);
    if (!(await waitConfirmed(signature))) {
      return res.status(202).json({ pending: true, signature }); // client retries via /api/pay/claim
    }
    const paidUntil = await creditPayment(signature, wallet);
    return res.status(200).json({ paidUntil, signature });
  } catch (e) {
    return sendError(res, e);
  }
}
