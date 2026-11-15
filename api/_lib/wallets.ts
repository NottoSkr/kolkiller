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

export type Confidence = "self-posted" | "public-attribution" | "linked-account" | "tracker-label" | "funding-link" | "unlinked";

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
  a1lon9: {
    handle: "a1lon9",
    name: "Alon (pump.fun co-founder)",
    wallets: [
      {
        address: "6DtEedWf9Wk5hA7Xth82Eq441yf5DA4aGLqaQAVfDokm",
        confidence: "self-posted",
        sourceUrl: "https://x.com/a1lon9/status/1940454662056169764",
        addedAt: "2026-11-15",
        note: "He posted a screenshot of his pump.fun profile (alonalon, 6DtE...Dokm) on Jul 2, 2025. The full address is the pump.fun profile named alonalon.",
      },
    ],
  },
  florinlunc: {
    handle: "florinlunc",
    name: "TolyTolys / Bull Crypto",
    wallets: [
      {
        address: "6PgpHqJkLsWdiRdqyP7Q72CkEht6DssKDRwysj71Kd4j",
        confidence: "self-posted",
        sourceUrl: "https://x.com/FlorinLunc",
        addedAt: "2026-11-15",
        note: "Posted in full in his X bio.",
      },
      {
        address: "7LpJBPuwQZuUdtUWmhphramaTnkfDnrbuDfzBvPbkWfH",
        confidence: "linked-account",
        sourceUrl: "https://pump.fun/profile/7LpJBPuwQZuUdtUWmhphramaTnkfDnrbuDfzBvPbkWfH",
        addedAt: "2026-11-15",
        note: "@FlorinLunc is linked on this wallet's pump.fun profile (TolyTolys).",
      },
    ],
  },
  toly: {
    handle: "toly",
    name: "Toly (Anatoly Yakovenko, Solana)",
    wallets: [],
  },
};

/** Nicknames, old handles and pump.fun names → current X handle. */
export const ALIASES: Record<string, string> = {
  ansem: "blknoiz06",
  tolytolys: "florinlunc",
  aeyakovenko: "toly",
  anatoly: "toly",
  alon: "a1lon9",
  alonalon: "a1lon9",
};

export const resolveHandle = (h: string): string => {
  const k = h.trim().replace(/^@/, "").toLowerCase();
  return ALIASES[k] ?? k;
};

export const CONFIRMED: Confidence[] = ["self-posted", "public-attribution", "linked-account"];

export function kolProfile(handle: string): KolProfile | null {
  const key = resolveHandle(handle);
  const imported = IMPORTED_KOLS[key];
  const manual = MANUAL_KOLS[key];
  if (!imported && !manual) return null;
  // Manual entries win for the same wallet address.
  const byAddr = new Map<string, WalletLink>();
  for (const w of imported?.wallets ?? []) byAddr.set(w.address, w);
  for (const w of manual?.wallets ?? []) byAddr.set(w.address, w);
  return { handle: key, name: manual?.name ?? imported?.name, wallets: [...byAddr.values()] };
}

/** Which KOL (if any) has this wallet on the map. */
export function kolByWallet(address: string): string | null {
  for (const src of [MANUAL_KOLS, IMPORTED_KOLS] as Record<string, KolProfile>[])
    for (const [h, p] of Object.entries(src)) if (p.wallets.some((w) => w.address === address)) return h;
  return null;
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
