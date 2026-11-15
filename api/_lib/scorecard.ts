// A KOL's scorecard: one row per receipt, kept in a hash per KOL (kk:score:<handle>).
// Facts only: what their counted wallets did around each post.
import { kv, k } from "./kv.js";
import type { ReceiptStats } from "./receipt.js";

export interface ScoreRow {
  id: string; // postId-ca-hours (also the /r/<id> share link)
  postId: string;
  postUrl: string;
  ca: string;
  symbol: string;
  postTime: number; // unix seconds
  hours: number;
  final: boolean; // the sell window has closed
  heldAtPost: number;
  boughtBefore: boolean;
  minutesBefore: number | null;
  sold: boolean;
  pctSold: number | null;
  hoursToSell: number | null;
  firstSellMinutes: number | null;
  paid: number; // SOL + USD-stable value spent before post, as recorded (SOL leg)
  received: number;
  updatedAt: number;
}

export const receiptId = (postId: string, ca: string, hours: number) => `${postId}-${ca}-${hours}`;

export function rowFrom(r: {
  post: { handle: string; postId: string; postTimeMs: number };
  ca: string; hours: number; stats: ReceiptStats; coin?: { symbol?: string };
}, final: boolean): ScoreRow {
  const s = r.stats;
  return {
    id: receiptId(r.post.postId, r.ca, r.hours),
    postId: r.post.postId,
    postUrl: `https://x.com/${r.post.handle}/status/${r.post.postId}`,
    ca: r.ca,
    symbol: r.coin?.symbol ?? "",
    postTime: Math.floor(r.post.postTimeMs / 1000),
    hours: r.hours,
    final,
    heldAtPost: s.heldAtPost,
    boughtBefore: s.boughtBeforePost,
    minutesBefore: s.firstBuyMinutesBeforePost,
    sold: s.soldAfterPost,
    pctSold: s.pctOfHoldingsSold,
    hoursToSell: s.hoursToSellThatMuch,
    firstSellMinutes: s.firstSellMinutesAfterPost,
    paid: s.entry?.sol ?? 0,
    received: s.exit?.sol ?? 0,
    updatedAt: Date.now(),
  };
}

export async function saveRow(handle: string, row: ScoreRow) {
  await kv("HSET", k("score", handle), row.id, JSON.stringify(row));
}

export async function scorecard(handle: string) {
  const flat = (await kv<string[] | null>("HGETALL", k("score", handle)).catch(() => null)) ?? [];
  const rows: ScoreRow[] = [];
  for (let i = 1; i < flat.length; i += 2) {
    try {
      rows.push(JSON.parse(flat[i]));
    } catch {
      /* skip bad row */
    }
  }
  rows.sort((a, b) => b.postTime - a.postTime);
  const n = rows.length;
  const held = rows.filter((r) => r.boughtBefore || r.heldAtPost > 0).length;
  const boughtBefore = rows.filter((r) => r.boughtBefore).length;
  const soldIn24h = rows.filter((r) => r.sold && r.hoursToSell != null && r.hoursToSell <= 24).length;
  const soldAny = rows.filter((r) => r.sold).length;
  return {
    handle,
    receipts: n,
    heldAtPost: held,
    boughtBefore,
    soldAfter: soldAny,
    soldWithin24h: soldIn24h,
    rows: rows.slice(0, 100),
  };
}
