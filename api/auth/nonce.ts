// Step 1 of sign-in: give the wallet a one-time message to sign. Signing a message moves no funds.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { randomBytes } from "node:crypto";
import { kv, k } from "../_lib/kv.js";
import { sendError, UserError } from "../_lib/http.js";
import { toPubkey } from "../_lib/solana.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const wallet = String(req.query.wallet ?? "").trim();
    toPubkey(wallet);
    if (!wallet) throw new UserError("Missing wallet.");
    const code = randomBytes(16).toString("hex");
    const message = [
      "KOL Killer sign-in",
      "",
      "Signing this only proves you own this wallet.",
      "It does NOT send a transaction, move funds, or approve any token.",
      "",
      `Wallet: ${wallet}`,
      `Code: ${code}`,
      `Time: ${new Date().toISOString()}`,
    ].join("\n");
    await kv("SET", k("nonce", wallet), message, "EX", 300); // expires in 5 minutes, single use
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ message });
  } catch (e) {
    return sendError(res, e);
  }
}
