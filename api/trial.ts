// Start the free 3-day trial. Wallet must be old enough, active enough, and hold a little SOL.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { requireWallet, sendError, UserError } from "./_lib/http.js";
import { getAccount, startTrial, TRIAL_MIN_SOL, TRIAL_MIN_TXS, TRIAL_MIN_WALLET_AGE_DAYS } from "./_lib/access.js";
import { rpc, toPubkey } from "./_lib/solana.js";
import { getOldestTxs } from "./_lib/helius.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== "POST") throw new UserError("POST only", 405);
    const wallet = await requireWallet(req);
    const acc = await getAccount(wallet);
    if (acc.trialUsed) throw new UserError("This wallet already used its free trial.");

    const [lamports, oldest] = await Promise.all([rpc().getBalance(toPubkey(wallet)), getOldestTxs(wallet, TRIAL_MIN_TXS)]);
    const sol = lamports / LAMPORTS_PER_SOL;
    const ageDays = oldest.length ? (Date.now() / 1000 - oldest[0].timestamp) / 86400 : 0;

    const problems: string[] = [];
    if (ageDays < TRIAL_MIN_WALLET_AGE_DAYS) problems.push(`wallet must be at least ${TRIAL_MIN_WALLET_AGE_DAYS} days old`);
    if (oldest.length < TRIAL_MIN_TXS) problems.push(`wallet needs at least ${TRIAL_MIN_TXS} past transactions`);
    if (sol < TRIAL_MIN_SOL) problems.push(`wallet must hold at least ${TRIAL_MIN_SOL} SOL`);
    if (problems.length) throw new UserError(`Not eligible for the free trial: ${problems.join("; ")}.`, 403, "trial_ineligible");

    const until = await startTrial(wallet);
    if (!until) throw new UserError("This wallet already used its free trial.");
    return res.status(200).json({ trialUntil: until });
  } catch (e) {
    return sendError(res, e);
  }
}
