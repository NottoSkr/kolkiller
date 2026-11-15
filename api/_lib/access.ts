// Who can run new lookups: paid users and trial users. All stored in the database by wallet.
import { kv, k } from "./kv.js";

export const PRICE_USDC = 5;
export const PAID_DAYS = 30;
export const TRIAL_DAYS = 3;
export const TRIAL_DAILY_LOOKUPS = 10;
export const PAID_DAILY_LOOKUPS = 100; // fair-use cap so one account can't burn all API credits

// Trial wallet requirements (blocks fresh burner wallets)
export const TRIAL_MIN_WALLET_AGE_DAYS = 30;
export const TRIAL_MIN_TXS = 20;
export const TRIAL_MIN_SOL = 0.05;

const DAY = 86_400_000;

/** Charging switch. Off by default; set KOLKILLER_PAYWALL=on in Vercel to turn trial + payments on. */
export const paywallOn = () => process.env.KOLKILLER_PAYWALL?.trim().toLowerCase() === "on";

export interface Account {
  wallet: string;
  status: "paid" | "trial" | "none";
  paidUntil: number | null;
  trialUntil: number | null;
  trialUsed: boolean;
  lookupsToday: number;
  dailyLimit: number;
}

const today = () => new Date().toISOString().slice(0, 10);

export async function getAccount(wallet: string): Promise<Account> {
  const [paid, trial, used] = await Promise.all([
    kv<string | null>("GET", k("paid", wallet)),
    kv<string | null>("GET", k("trial", wallet)),
    kv<string | null>("GET", k("daily", wallet, today())),
  ]);
  const now = Date.now();
  const paidUntil = paid ? Number(paid) : null;
  const trialUntil = trial ? Number(trial) : null;
  const status = paidUntil && paidUntil > now ? "paid" : trialUntil && trialUntil > now ? "trial" : "none";
  return {
    wallet,
    status,
    paidUntil,
    trialUntil,
    trialUsed: trialUntil != null,
    lookupsToday: used ? Number(used) : 0,
    dailyLimit: status === "paid" ? PAID_DAILY_LOOKUPS : TRIAL_DAILY_LOOKUPS,
  };
}

/** Counts one lookup. Returns false if the daily limit is hit. */
export async function useLookup(acc: Account): Promise<boolean> {
  const key = k("daily", acc.wallet, today());
  const n = await kv<number>("INCR", key);
  if (n === 1) await kv("EXPIRE", key, 2 * 86400);
  return n <= acc.dailyLimit;
}

/** One trial per wallet, ever. Returns false if this wallet already had one. */
export async function startTrial(wallet: string): Promise<number | null> {
  const until = Date.now() + TRIAL_DAYS * DAY;
  const ok = await kv<string | null>("SET", k("trial", wallet), until, "NX");
  return ok ? until : null;
}

/** Adds 30 days, stacking on any time left. */
export async function addPaidTime(wallet: string): Promise<number> {
  const cur = Number((await kv<string | null>("GET", k("paid", wallet))) ?? 0);
  const until = Math.max(Date.now(), cur) + PAID_DAYS * DAY;
  await kv("SET", k("paid", wallet), until);
  return until;
}
