// Sends the wallet-signed payment, waits for confirmation, verifies it, and unlocks 30 days.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { body, requireWallet, sendError, UserError } from "../_lib/http.js";
import { rpc } from "../_lib/solana.js";
import { creditPayment } from "../_lib/credit.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== "POST") throw new UserError("POST only", 405);
    const wallet = await requireWallet(req);
    const { tx = "" } = body<{ tx?: string }>(req);

    const raw = Buffer.from(tx, "base64");
    const parsed = Transaction.from(raw);
    if (parsed.feePayer?.toBase58() !== wallet || !parsed.signature) throw new UserError("Payment must be signed by your signed-in wallet.");
    const signature = bs58.encode(parsed.signature);

    const c = rpc();
    await c.sendRawTransaction(raw, { skipPreflight: false, maxRetries: 3 });
    try {
      await c.confirmTransaction(
        { signature, blockhash: parsed.recentBlockhash!, lastValidBlockHeight: parsed.lastValidBlockHeight ?? 0 },
        "confirmed",
      );
    } catch {
      return res.status(202).json({ pending: true, signature }); // client will retry via /api/pay/claim
    }

    const paidUntil = await creditPayment(signature, wallet);
    return res.status(200).json({ paidUntil, signature });
  } catch (e) {
    return sendError(res, e);
  }
}
