// KOL wallet-link map. Every link needs a public proof URL.
//
// Confidence levels:
//  - "self-posted":        the KOL posted this wallet themselves (strongest)
//  - "public-attribution": clearly and publicly tied to them (e.g. their own site, a widely-cited on-chain ID)
//  - "funding-link":       only connected because it funded / was funded by a confirmed wallet.
//                          Shown on the map, NEVER called "their wallet", NEVER counted in receipts.
//
// A wrong wallet = a false receipt. When in doubt, use "funding-link" or leave it out.

export type Confidence = "self-posted" | "public-attribution" | "funding-link";

export interface WalletLink {
  address: string;
  confidence: Confidence;
  sourceUrl: string; // the proof
  addedAt: string; // YYYY-MM-DD
  note?: string;
  linkedTo?: string; // for funding-link: the confirmed wallet it's connected to
}

export interface KolProfile {
  handle: string; // X handle, lowercase, no @
  wallets: WalletLink[];
}

export const KOLS: Record<string, KolProfile> = {
  // example:
  // somekol: {
  //   handle: "somekol",
  //   wallets: [
  //     { address: "WALLET", confidence: "self-posted", sourceUrl: "https://x.com/somekol/status/123", addedAt: "2026-11-15" },
  //     { address: "OTHER", confidence: "funding-link", linkedTo: "WALLET",
  //       sourceUrl: "https://solscan.io/tx/SIG", addedAt: "2026-11-15", note: "Sent 5 SOL to WALLET" },
  //   ],
  // },
};

export const CONFIRMED: Confidence[] = ["self-posted", "public-attribution"];

export const kolProfile = (handle: string): KolProfile | null => KOLS[handle.toLowerCase()] ?? null;

/** Only wallets confirmed as theirs. These are the only ones used in receipts. */
export const confirmedWallets = (handle: string): WalletLink[] =>
  (kolProfile(handle)?.wallets ?? []).filter((w) => CONFIRMED.includes(w.confidence));
