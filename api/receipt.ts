// GET /api/receipt?post=<x link>&ca=<token mint>&hours=24
// Returns facts only: trades + timestamps + simple stats.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { parsePostLink } from "./_lib/xpost.js";
import { walletsFor } from "./_lib/wallets.js";
import { getTxsInWindow } from "./_lib/helius.js";
import { extractTrades, computeStats, followerEntry } from "./_lib/receipt.js";

const SOLANA_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

// Best-effort free-tier rate limit (per server instance). Swap for Upstash/KV later.
const hits = new Map<string, { n: number; reset: number }>();
const LIMIT_PER_MIN = 10;

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now > h.reset) { hits.set(ip, { n: 1, reset: now + 60_000 }); return false; }
  h.n++;
  return h.n > LIMIT_PER_MIN;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const ip = String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim() || "unknown";
  if (rateLimited(ip)) return res.status(429).json({ error: "Slow down: too many lookups. Try again in a minute." });

  const post = parsePostLink(String(req.query.post ?? ""));
  const ca = String(req.query.ca ?? "").trim();
  const hours = Math.min(72, Math.max(1, Number(req.query.hours) || 24));

  if (!post) return res.status(400).json({ error: "That doesn't look like an X post link (x.com/handle/status/123...)." });
  if (!SOLANA_ADDR.test(ca)) return res.status(400).json({ error: "That doesn't look like a Solana token address." });

  const wallets = walletsFor(post.handle);
  if (wallets.length === 0) {
    return res.status(200).json({ post, ca, status: "no_verified_wallets", wallets: [], trades: [], stats: null });
  }

  const postSec = Math.floor(post.postTimeMs / 1000);
  const from = postSec - hours * 3600;
  const to = Math.min(postSec + hours * 3600, Math.floor(Date.now() / 1000));
  const addrs = wallets.map((w) => w.address);

  try {
    // All fetches in parallel; math happens in code after.
    const [walletTxs, mintTxs] = await Promise.all([
      Promise.all(addrs.map((a) => getTxsInWindow(a, from, to))),
      getTxsInWindow(ca, postSec, Math.min(postSec + 3600, to)).catch(() => []),
    ]);
    const trades = extractTrades(walletTxs.flat(), ca, addrs);
    const stats = computeStats(trades, postSec);
    const followers = followerEntry(mintTxs, ca, addrs, postSec);

    // Cache at Vercel's edge: same post + CA = same answer, no extra API credits.
    const windowClosed = to >= postSec + hours * 3600;
    res.setHeader("Cache-Control", windowClosed ? "public, s-maxage=604800" : "public, s-maxage=300");
    return res.status(200).json({
      post, ca, hours, status: "ok",
      wallets: wallets.map(({ address, source, sourceUrl }) => ({ address, source, sourceUrl })),
      trades, stats, followers,
    });
  } catch (e) {
    return res.status(502).json({ error: (e as Error).message });
  }
}
