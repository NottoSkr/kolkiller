export interface Trade {
  signature: string;
  time: number;
  wallet: string;
  side: "buy" | "sell";
  tokenAmount: number;
  solAmount: number;
}

export interface ReceiptStats {
  boughtBeforePost: boolean;
  firstBuyMinutesBeforePost: number | null;
  tokensBoughtBeforePost: number;
  solSpentBeforePost: number;
  avgEntrySolPerToken: number | null;
  soldAfterPost: boolean;
  firstSellMinutesAfterPost: number | null;
  tokensSoldAfterPost: number;
  solReceivedAfterPost: number;
  avgExitSolPerToken: number | null;
  pctOfPrePostBagSold: number | null;
  hoursToSellThatMuch: number | null;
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
  status: "ok" | "no_verified_wallets";
  post: { handle: string; postId: string; postTimeMs: number };
  ca: string;
  hours?: number;
  wallets: { address: string; source: string; sourceUrl: string }[];
  trades: Trade[];
  stats: ReceiptStats | null;
  followers?: { buyers: number; avgEntrySolPerToken: number | null };
}
