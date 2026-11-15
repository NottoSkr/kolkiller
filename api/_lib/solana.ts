// Server-side Solana calls via plain JSON-RPC to Helius (no Solana SDK on the server).
// The wallet builds and signs the $5 USDC payment in the browser; the server sends it
// and then verifies on-chain that the right amount reached the right wallet.
import { PRICE_USDC } from "./access.js";
import { UserError } from "./http.js";
import { b58encode, isAddress } from "./b58.js";

export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDC_DECIMALS = 6;
export const PRICE_BASE_UNITS = BigInt(PRICE_USDC * 10 ** USDC_DECIMALS);

export async function rpc<T>(method: string, params: unknown[] | Record<string, unknown>): Promise<T> {
  const key = process.env.HELIUS_API_KEY;
  if (!key) throw new Error("HELIUS_API_KEY is not set on the server");
  // Retry on Helius rate limits (429) with backoff: 0.4s, 0.8s, 1.6s, 3.2s.
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://mainnet.helius-rpc.com/?api-key=${key}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await new Promise((ok) => setTimeout(ok, 400 * 2 ** attempt));
      continue;
    }
    const text = await res.text();
    let json: { result?: T; error?: { message: string } };
    try {
      json = JSON.parse(text);
    } catch {
      throw new UserError(`Helius ${res.status}: ${text.slice(0, 80)}`, 502);
    }
    if (json.error) throw new UserError(`Solana: ${json.error.message}`, 502);
    return json.result as T;
  }
}

export function paymentWallet(): string {
  const w = process.env.KOLKILLER_PAYMENT_WALLET?.trim() ?? "";
  if (!isAddress(w)) throw new Error("KOLKILLER_PAYMENT_WALLET is missing or invalid on the server");
  return w;
}

export function assertAddress(addr: string): string {
  if (!isAddress(addr)) throw new UserError("Invalid wallet address.");
  return addr;
}

export async function solBalance(wallet: string): Promise<number> {
  const r = await rpc<{ value: number }>("getBalance", [wallet, { commitment: "confirmed" }]);
  return r.value / 1e9;
}

type TokenAccts = { value: { account: { data: { parsed: { info: { tokenAmount: { amount: string } } } } } }[] };

async function usdcAccounts(owner: string) {
  return rpc<TokenAccts>("getTokenAccountsByOwner", [owner, { mint: USDC_MINT }, { encoding: "jsonParsed", commitment: "confirmed" }]);
}

/** What the browser needs to build the payment. */
export async function paymentQuote(payer: string) {
  const to = paymentWallet();
  const [payerAccts, toAccts, bh] = await Promise.all([
    usdcAccounts(payer),
    usdcAccounts(to),
    rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>("getLatestBlockhash", [{ commitment: "confirmed" }]),
  ]);
  const balance = payerAccts.value.reduce((s, a) => s + BigInt(a.account.data.parsed.info.tokenAmount.amount), 0n);
  if (balance < PRICE_BASE_UNITS) {
    throw new UserError(`This wallet needs at least ${PRICE_USDC} USDC (plus a little SOL for the network fee).`);
  }
  return {
    paymentWallet: to,
    usdcMint: USDC_MINT,
    decimals: USDC_DECIMALS,
    amount: PRICE_BASE_UNITS.toString(),
    createRecipientAccount: toAccts.value.length === 0, // only if the receiving wallet never held USDC
    blockhash: bh.value.blockhash,
    lastValidBlockHeight: bh.value.lastValidBlockHeight,
  };
}

/** Sends a signed transaction; returns its signature. */
export async function sendSigned(txBase64: string): Promise<string> {
  const raw = Buffer.from(txBase64, "base64");
  if (raw.length < 66 || raw[0] < 1) throw new UserError("Invalid signed transaction.");
  const signature = b58encode(raw.subarray(1, 65)); // first signature = fee payer's
  await rpc<string>("sendTransaction", [txBase64, { encoding: "base64", preflightCommitment: "confirmed", maxRetries: 3 }]);
  return signature;
}

/** Waits up to `ms` for confirmation. Returns false on timeout. */
export async function waitConfirmed(signature: string, ms = 40_000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const r = await rpc<{ value: ({ confirmationStatus?: string; err: unknown } | null)[] }>("getSignatureStatuses", [[signature]]);
    const s = r.value[0];
    if (s?.err) throw new UserError("The payment failed on-chain. No funds were taken except the network fee.");
    if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return true;
    await new Promise((ok) => setTimeout(ok, 2000));
  }
  return false;
}

type Bal = { mint: string; owner?: string; uiTokenAmount: { amount: string } };
type ParsedTx = {
  blockTime: number | null;
  meta: { err: unknown; preTokenBalances?: Bal[]; postTokenBalances?: Bal[] } | null;
  transaction: { message: { accountKeys: { pubkey: string; signer: boolean }[] } };
};

/** Checks on-chain that `signature` is a successful, recent 5 USDC payment from `wallet` to our payment wallet. */
export async function verifyPayment(signature: string, wallet: string): Promise<void> {
  const tx = await rpc<ParsedTx | null>("getTransaction", [
    signature,
    { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" },
  ]);
  if (!tx) throw new UserError("Payment not found on-chain yet. Try again in a few seconds.", 404, "pending");
  if (tx.meta?.err) throw new UserError("That transaction failed on-chain.");
  const signers = tx.transaction.message.accountKeys.filter((a) => a.signer).map((a) => a.pubkey);
  if (!signers.includes(wallet)) throw new UserError("That payment wasn't signed by your wallet.");
  if (!tx.blockTime || Date.now() / 1000 - tx.blockTime > 86_400) throw new UserError("That payment is too old to claim.");

  const to = paymentWallet();
  const total = (list?: Bal[]) =>
    (list ?? []).filter((b) => b.mint === USDC_MINT && b.owner === to).reduce((s, b) => s + BigInt(b.uiTokenAmount.amount), 0n);
  const received = total(tx.meta?.postTokenBalances) - total(tx.meta?.preTokenBalances);
  if (received < PRICE_BASE_UNITS) throw new UserError(`That transaction didn't send ${PRICE_USDC} USDC to KOL Killer.`);
}
