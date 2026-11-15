// Payments: build the $5 USDC transfer server-side, then verify it on-chain before unlocking.
import { Connection, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { PRICE_USDC } from "./access.js";
import { UserError } from "./http.js";

export const USDC_MINT = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const USDC_DECIMALS = 6;
const PRICE_BASE_UNITS = BigInt(PRICE_USDC * 10 ** USDC_DECIMALS);

export function rpc(): Connection {
  const key = process.env.HELIUS_API_KEY;
  if (!key) throw new Error("HELIUS_API_KEY is not set on the server");
  return new Connection(`https://mainnet.helius-rpc.com/?api-key=${key}`, "confirmed");
}

export function paymentWallet(): PublicKey {
  const w = process.env.KOLKILLER_PAYMENT_WALLET?.trim();
  if (!w) throw new Error("KOLKILLER_PAYMENT_WALLET is not set on the server");
  return new PublicKey(w);
}

export function toPubkey(addr: string): PublicKey {
  try {
    return new PublicKey(addr);
  } catch {
    throw new UserError("Invalid wallet address.");
  }
}

function usdcAccount(owner: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([owner.toBuffer(), TOKEN_PROGRAM.toBuffer(), USDC_MINT.toBuffer()], ATA_PROGRAM)[0];
}

/** Unsigned transaction: payer sends 5 USDC to the payment wallet. Nothing else. */
export async function buildPaymentTx(payer: PublicKey): Promise<string> {
  const c = rpc();
  const to = paymentWallet();
  const src = usdcAccount(payer);
  const dst = usdcAccount(to);
  const [srcBal, dstInfo, bh] = await Promise.all([
    c.getTokenAccountBalance(src).catch(() => null),
    c.getAccountInfo(dst),
    c.getLatestBlockhash("confirmed"),
  ]);
  if (!srcBal || BigInt(srcBal.value.amount) < PRICE_BASE_UNITS) {
    throw new UserError(`This wallet needs at least ${PRICE_USDC} USDC (plus a little SOL for the network fee).`);
  }

  const tx = new Transaction({ feePayer: payer, blockhash: bh.blockhash, lastValidBlockHeight: bh.lastValidBlockHeight });

  // Only if the receiving wallet has never held USDC (one-time account setup).
  if (!dstInfo) {
    tx.add(
      new TransactionInstruction({
        programId: ATA_PROGRAM,
        keys: [
          { pubkey: payer, isSigner: true, isWritable: true },
          { pubkey: dst, isSigner: false, isWritable: true },
          { pubkey: to, isSigner: false, isWritable: false },
          { pubkey: USDC_MINT, isSigner: false, isWritable: false },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
          { pubkey: TOKEN_PROGRAM, isSigner: false, isWritable: false },
        ],
        data: Buffer.from([1]), // CreateIdempotent
      }),
    );
  }

  // SPL Token TransferChecked: exactly PRICE_USDC USDC.
  const data = Buffer.alloc(10);
  data.writeUInt8(12, 0);
  data.writeBigUInt64LE(PRICE_BASE_UNITS, 1);
  data.writeUInt8(USDC_DECIMALS, 9);
  tx.add(
    new TransactionInstruction({
      programId: TOKEN_PROGRAM,
      keys: [
        { pubkey: src, isSigner: false, isWritable: true },
        { pubkey: USDC_MINT, isSigner: false, isWritable: false },
        { pubkey: dst, isSigner: false, isWritable: true },
        { pubkey: payer, isSigner: true, isWritable: false },
      ],
      data,
    }),
  );
  tx.add(new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [], data: Buffer.from("KOL Killer: 30 days access", "utf8") }));

  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
}

/** Checks on-chain that `signature` is a successful, recent 5 USDC payment from `wallet` to our payment wallet. */
export async function verifyPayment(signature: string, wallet: string): Promise<void> {
  const tx = await rpc().getParsedTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
  if (!tx) throw new UserError("Payment not found on-chain yet. Try again in a few seconds.", 404, "pending");
  if (tx.meta?.err) throw new UserError("That transaction failed on-chain.");
  const signers = tx.transaction.message.accountKeys.filter((a) => a.signer).map((a) => a.pubkey.toBase58());
  if (!signers.includes(wallet)) throw new UserError("That payment wasn't signed by your wallet.");
  if (!tx.blockTime || Date.now() / 1000 - tx.blockTime > 86_400) throw new UserError("That payment is too old to claim.");

  const to = paymentWallet().toBase58();
  const mint = USDC_MINT.toBase58();
  type Bal = { mint: string; owner?: string; uiTokenAmount: { amount: string } };
  const total = (list?: Bal[] | null) =>
    (list ?? []).filter((b) => b.mint === mint && b.owner === to).reduce((s, b) => s + BigInt(b.uiTokenAmount.amount), 0n);
  const received = total(tx.meta?.postTokenBalances) - total(tx.meta?.preTokenBalances);
  if (received < PRICE_BASE_UNITS) throw new UserError(`That transaction didn't send ${PRICE_USDC} USDC to KOL Killer.`);
}
