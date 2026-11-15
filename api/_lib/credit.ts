import { kv, k } from "./kv.js";
import { addPaidTime } from "./access.js";
import { verifyPayment } from "./solana.js";
import { UserError } from "./http.js";

/** Verify on-chain, make sure the same payment can't be claimed twice, then add 30 days. */
export async function creditPayment(signature: string, wallet: string): Promise<number> {
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(signature)) throw new UserError("Invalid transaction signature.");
  await verifyPayment(signature, wallet);
  const fresh = await kv<string | null>("SET", k("paysig", signature), wallet, "NX");
  if (!fresh) throw new UserError("This payment was already used.", 409);
  return addPaidTime(wallet);
}
