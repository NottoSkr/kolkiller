// VERIFIED KOL wallets only.
// Rule: a wallet goes here ONLY if the KOL posted it themselves, or it's publicly and
// clearly attributed to them. A wrong wallet = a false receipt. Every entry needs a source.
//
// Key = X handle, lowercase, no @.

export interface WalletLink {
  address: string;
  source: "self-posted" | "public-attribution";
  sourceUrl: string; // link to the post/page that proves the wallet belongs to them
  addedAt: string; // YYYY-MM-DD
  note?: string;
}

export const VERIFIED_WALLETS: Record<string, WalletLink[]> = {
  // example:
  // somekol: [
  //   {
  //     address: "WALLET_ADDRESS_HERE",
  //     source: "self-posted",
  //     sourceUrl: "https://x.com/somekol/status/123...",
  //     addedAt: "2026-11-15",
  //   },
  // ],
};

export function walletsFor(handle: string): WalletLink[] {
  return VERIFIED_WALLETS[handle.toLowerCase()] ?? [];
}
