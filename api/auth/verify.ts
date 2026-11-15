// Step 2 of sign-in: check the wallet's signature, then hand back a session token.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createPublicKey, randomBytes, verify } from "node:crypto";
import { kv, k } from "../_lib/kv.js";
import { body, sendError, UserError } from "../_lib/http.js";
import { b58decode } from "../_lib/b58.js";
import { assertAddress } from "../_lib/solana.js";

const SESSION_SECONDS = 30 * 86400;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== "POST") throw new UserError("POST only", 405);
    const { wallet = "", signature = "" } = body<{ wallet?: string; signature?: string }>(req);
    assertAddress(wallet);
    const pk = b58decode(wallet)!;

    const message = await kv<string | null>("GET", k("nonce", wallet));
    if (!message) throw new UserError("Sign-in expired. Please try again.", 401);
    await kv("DEL", k("nonce", wallet)); // single use

    const key = createPublicKey({
      key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(pk).toString("base64url") },
      format: "jwk",
    });
    const ok = verify(null, Buffer.from(message, "utf8"), key, Buffer.from(signature, "base64"));
    if (!ok) throw new UserError("Signature didn't match this wallet.", 401);

    const token = randomBytes(32).toString("hex");
    await kv("SET", k("sess", token), wallet, "EX", SESSION_SECONDS);
    return res.status(200).json({ token, wallet });
  } catch (e) {
    return sendError(res, e);
  }
}
