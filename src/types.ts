export type Side = "buy" | "sell" | "transfer_in" | "transfer_out";

export interface Trade {
  signature: string;
  time: number;
  side: Side;
  tokenAmount: number;
  sol: number;
  usd: number;
}

export interface Quote {
  tokens: number;
  sol: number;
  usd: number;
}

export interface ReceiptStats {
  heldAtPost: number;
  boughtBeforePost: boolean;
  firstBuyMinutesBeforePost: number | null;
  entry: Quote | null;
  soldAfterPost: boolean;
  firstSellMinutesAfterPost: number | null;
  exit: Quote | null;
  pctOfHoldingsSold: number | null;
  hoursToSellThatMuch: number | null;
  movedOutAfterPost: number;
}

export type Confidence = "self-posted" | "public-attribution" | "linked-account" | "tracker-label" | "funding-link" | "unlinked";

export interface WalletLink {
  address: string;
  confidence: Confidence;
  sourceUrl: string;
  addedAt?: string;
  note?: string;
  linkedTo?: string;
  holdings?: { mint: string; symbol: string | null; name: string | null; amount: number; pctOfSupply: number | null; valueUsd: number | null }[];
}

export interface AccountInfo {
  wallet: string;
  status: "paid" | "trial" | "none";
  paidUntil: number | null;
  trialUntil: number | null;
  trialUsed: boolean;
  lookupsToday: number;
  dailyLimit: number;
}

export interface Pricing {
  priceUsdc: number;
  paidDays: number;
  trialDays: number;
  trialDaily: number;
  paidDaily: number;
  trialRules: { minAgeDays: number; minTxs: number; minSol: number };
  paymentWallet: string;
}

export interface ReceiptResponse {
  status: "ok" | "no_verified_wallets" | "pick_token";
  coins?: { mint: string; symbol: string; name: string; buysBefore: number; sellsAfter: number; trades: number; firstTime: number }[];
  post: { handle: string; postId: string; postTimeMs: number };
  ca: string;
  hours?: number;
  lookbackDays?: number;
  wallets: WalletLink[];
  walletMap?: WalletLink[];
  trades: Trade[];
  stats: ReceiptStats | null;
  coin?: { symbol: string; name: string };
}
