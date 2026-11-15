// Builds the $5 USDC payment in the browser. It contains only: (optional) create the
// receiving USDC account, transfer exactly the price, and a memo. No approvals, no delegations.
import { PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { Buffer } from "buffer";

const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export interface PaymentQuote {
  paymentWallet: string;
  usdcMint: string;
  decimals: number;
  amount: string;
  createRecipientAccount: boolean;
  blockhash: string;
  lastValidBlockHeight: number;
}

const ata = (owner: PublicKey, mint: PublicKey) =>
  PublicKey.findProgramAddressSync([owner.toBuffer(), TOKEN_PROGRAM.toBuffer(), mint.toBuffer()], ATA_PROGRAM)[0];

export function buildPayment(payer: PublicKey, q: PaymentQuote): Transaction {
  const mint = new PublicKey(q.usdcMint);
  const to = new PublicKey(q.paymentWallet);
  const src = ata(payer, mint);
  const dst = ata(to, mint);
  const tx = new Transaction({ feePayer: payer, blockhash: q.blockhash, lastValidBlockHeight: q.lastValidBlockHeight });

  if (q.createRecipientAccount) {
    tx.add(
      new TransactionInstruction({
        programId: ATA_PROGRAM,
        keys: [
          { pubkey: payer, isSigner: true, isWritable: true },
          { pubkey: dst, isSigner: false, isWritable: true },
          { pubkey: to, isSigner: false, isWritable: false },
          { pubkey: mint, isSigner: false, isWritable: false },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
          { pubkey: TOKEN_PROGRAM, isSigner: false, isWritable: false },
        ],
        data: Buffer.from([1]), // CreateIdempotent
      }),
    );
  }

  const data = Buffer.alloc(10);
  data.writeUInt8(12, 0); // TransferChecked
  data.writeBigUInt64LE(BigInt(q.amount), 1);
  data.writeUInt8(q.decimals, 9);
  tx.add(
    new TransactionInstruction({
      programId: TOKEN_PROGRAM,
      keys: [
        { pubkey: src, isSigner: false, isWritable: true },
        { pubkey: mint, isSigner: false, isWritable: false },
        { pubkey: dst, isSigner: false, isWritable: true },
        { pubkey: payer, isSigner: true, isWritable: false },
      ],
      data,
    }),
  );
  tx.add(new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [], data: Buffer.from("KOL Killer: 30 days access", "utf8") }));
  return tx;
}
