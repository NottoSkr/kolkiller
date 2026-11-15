import { IMPORTED_KOLS } from "../_data/kolwallets.js";

// KOL wallet-link map. Every link needs a public proof URL.
//
// Confidence levels:
//  - "self-posted":        the KOL posted this wallet themselves (strongest)
//  - "public-attribution": clearly and publicly tied to them (e.g. their own site, a widely-cited on-chain ID)
//  - "linked-account":     the wallet's owner linked this X account to the wallet on a platform
//                          (e.g. pump.fun profile's linked X). Strong: only the owner can do that.
//  - "tracker-label":      a third-party tracker (e.g. Kolscan) labels it as theirs. Shown on the map,
//                          NEVER counted in receipts.
//  - "funding-link":       only connected because it funded / was funded by a confirmed wallet.
//                          Shown on the map, NEVER called "their wallet", NEVER counted in receipts.
//
// A wrong wallet = a false receipt. When in doubt, use "funding-link" or leave it out.

export type Confidence = "self-posted" | "public-attribution" | "linked-account" | "tracker-label" | "funding-link";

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
  name?: string;
  wallets: WalletLink[];
}

/** Hand-added KOLs and wallets. These are merged on top of the imported list (data/ → api/_data/). */
export const MANUAL_KOLS: Record<string, KolProfile> = {
  blknoiz06: {
    handle: "blknoiz06",
    name: "Ansem",
    wallets: [
      {
        address: "GV6UUmNxz2RpKxmNAPadYKb7uQpszwqQAu3qLJxVdC52",
        confidence: "linked-account",
        sourceUrl: "https://pump.fun/profile/GV6UUmNxz2RpKxmNAPadYKb7uQpszwqQAu3qLJxVdC52",
        addedAt: "2026-11-15",
        note: "@blknoiz06 is linked on this wallet's pump.fun profile (ansemconzimp).",
      },
      {
        address: "AVAZvHLR2PcWpDf8BXY4rVxNHYRBytycHkcB5z5QNXYm",
        confidence: "tracker-label",
        sourceUrl: "https://ourcryptotalk.com/news/ansem-wallet-denial-ansem-token-frenzy",
        addedAt: "2026-11-15",
        note: "DISPUTED: trackers labeled this wallet as Ansem's for years; he publicly denied it on X on June 16, 2026. Not counted.",
      },
    ],
  },
};

export const CONFIRMED: Confidence[] = ["self-posted", "public-attribution", "linked-account"];

export function kolProfile(handle: string): KolProfile | null {
  const key = handle.toLowerCase();
  const imported = IMPORTED_KOLS[key];
  const manual = MANUAL_KOLS[key];
  if (!imported && !manual) return null;
  // Manual entries win for the same wallet address.
  const byAddr = new Map<string, WalletLink>();
  for (const w of imported?.wallets ?? []) byAddr.set(w.address, w);
  for (const w of manual?.wallets ?? []) byAddr.set(w.address, w);
  return { handle: key, name: manual?.name ?? imported?.name, wallets: [...byAddr.values()] };
}

/** Only wallets confirmed as theirs. These are the only ones used in receipts. */
export const confirmedWallets = (handle: string): WalletLink[] =>
  (kolProfile(handle)?.wallets ?? []).filter((w) => CONFIRMED.includes(w.confidence));

/** Every wallet on the map, with its KOL handle (for coin lookups). */
export function allKolWallets(): { handle: string; name?: string; wallet: WalletLink }[] {
  const handles = new Set([...Object.keys(IMPORTED_KOLS), ...Object.keys(MANUAL_KOLS)]);
  const out: { handle: string; name?: string; wallet: WalletLink }[] = [];
  for (const h of handles) {
    const p = kolProfile(h);
    if (!p) continue;
    for (const w of p.wallets) if (w.confidence !== "funding-link") out.push({ handle: h, name: p.name, wallet: w });
  }
  return out;
}
