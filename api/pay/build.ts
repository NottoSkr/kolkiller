// Gives the browser what it needs to build the $5 USDC payment (recipient, amount, recent blockhash).
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireWallet, sendError, UserError } from "../_lib/http.js";
import { paymentQuote } from "../_lib/solana.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== "POST") throw new UserError("POST only", 405);
    const wallet = await requireWallet(req);
    return res.status(200).json(await paymentQuote(wallet));
  } catch (e) {
    return sendError(res, e);
  }
}
