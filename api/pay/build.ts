// Builds the unsigned $5 USDC payment for the signed-in wallet to approve.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireWallet, sendError, UserError } from "../_lib/http.js";
import { buildPaymentTx, toPubkey } from "../_lib/solana.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== "POST") throw new UserError("POST only", 405);
    const wallet = await requireWallet(req);
    const tx = await buildPaymentTx(toPubkey(wallet));
    return res.status(200).json({ tx });
  } catch (e) {
    return sendError(res, e);
  }
}
