// Current user's access status.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireWallet, sendError } from "./_lib/http.js";
import {
  getAccount, PRICE_USDC, PAID_DAYS, TRIAL_DAYS, TRIAL_DAILY_LOOKUPS, PAID_DAILY_LOOKUPS,
  TRIAL_MIN_WALLET_AGE_DAYS, TRIAL_MIN_TXS, TRIAL_MIN_SOL,
} from "./_lib/access.js";
import { paymentWallet } from "./_lib/solana.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const wallet = await requireWallet(req);
    const account = await getAccount(wallet);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      account,
      pricing: {
        priceUsdc: PRICE_USDC, paidDays: PAID_DAYS, trialDays: TRIAL_DAYS,
        trialDaily: TRIAL_DAILY_LOOKUPS, paidDaily: PAID_DAILY_LOOKUPS,
        trialRules: { minAgeDays: TRIAL_MIN_WALLET_AGE_DAYS, minTxs: TRIAL_MIN_TXS, minSol: TRIAL_MIN_SOL },
        paymentWallet: paymentWallet().toBase58(),
      },
    });
  } catch (e) {
    return sendError(res, e);
  }
}
