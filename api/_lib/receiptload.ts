// Load a saved receipt by its share id (postId-ca-hours).
import { kv, k } from "./kv.js";
import type { ReceiptStats } from "./receipt.js";

export interface SavedReceipt {
  post: { handle: string; postId: string; postTimeMs: number; url?: string };
  ca: string;
  hours: number;
  stats: ReceiptStats | null;
  coin?: { symbol?: string; name?: string };
}

export function parseId(id: string): { postId: string; ca: string; hours: number } | null {
  const m = /^(\d{5,25})-([1-9A-HJ-NP-Za-km-z]{32,44})-(\d{1,2})$/.exec(id);
  return m ? { postId: m[1], ca: m[2], hours: Number(m[3]) } : null;
}

export async function loadReceipt(id: string): Promise<SavedReceipt | null> {
  const p = parseId(id);
  if (!p) return null;
  const raw = await kv<string | null>("GET", k("receipt", "v2", p.postId, p.ca, String(p.hours))).catch(() => null);
  return raw ? (JSON.parse(raw) as SavedReceipt) : null;
}

const mins = (m: number) => (m >= 120 ? `${Math.round(m / 60)}h` : `${Math.round(m)} min`);

/** One-line facts for link previews. */
export function factLines(r: SavedReceipt): string[] {
  const s = r.stats;
  if (!s) return ["No counted wallets traded this coin around the post."];
  const out: string[] = [];
  out.push(s.boughtBeforePost && s.firstBuyMinutesBeforePost != null ? `Bought ${mins(s.firstBuyMinutesBeforePost)} before the post` : s.heldAtPost > 0 ? "Already holding at post time" : "No buys before the post");
  if (s.soldAfterPost) {
    const pct = s.pctOfHoldingsSold != null ? `${Math.round(s.pctOfHoldingsSold)}% of holdings` : "some tokens";
    out.push(`Sold ${pct}${s.hoursToSellThatMuch != null ? ` within ${s.hoursToSellThatMuch}h` : ""} after`);
  } else out.push(`No sells in the ${r.hours}h after`);
  return out;
}
