// GET /api/receipt?post=<x link>&ca=<token mint>&hours=24
// Facts only: trades + timestamps + simple stats.
// Saved receipts are free for anyone (that's what shared links open).
// New lookups need a signed-in wallet with an active trial or paid plan.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { parsePostLink } from "./_lib/xpost.js";
import { walletsFor } from "./_lib/wallets.js";
import { getTxsInWindow } from "./_lib/helius.js";
import { extractTrades, computeStats, followerEntry } from "./_lib/receipt.js";
import { kv, k } from "./_lib/kv.js";
import { sendError, sessionWallet, UserError } from "./_lib/http.js";
import { getAccount, paywallOn, useLookup } from "./_lib/access.js";

const SOLANA_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

// Per-IP burst limit (per server instance), on top of per-wallet daily limits.
const hits = new Map<string, { n: number; reset: number }>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now > h.reset) {
    hits.set(ip, { n: 1, reset: now + 60_000 });
    return false;
  }
  return ++h.n > 20;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const ip = String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim() || "unknown";
    if (rateLimited(ip)) throw new UserError("Slow down: too many requests. Try again in a minute.", 429);

    const post = parsePostLink(String(req.query.post ?? ""));
    const ca = String(req.query.ca ?? "").trim();
    const hours = Math.min(72, Math.max(1, Number(req.query.hours) || 24));
    if (!post) throw new UserError("That doesn't look like an X post link (x.com/handle/status/123...).");
    if (!SOLANA_ADDR.test(ca)) throw new UserError("That doesn't look like a Solana token address.");

    // Free: no verified wallets means nothing to look up.
    const wallets = walletsFor(post.handle);
    if (wallets.length === 0) {
      return res.status(200).json({ post, ca, status: "no_verified_wallets", wallets: [], trades: [], stats: null });
    }

    // Free: already-generated receipt.
    const receiptKey = k("receipt", post.postId, ca, String(hours));
    const saved = await kv<string | null>("GET", receiptKey).catch(() => null);
    if (saved) return res.status(200).json({ ...JSON.parse(saved), cached: true });

    // New lookup: while charging is on, must be signed in with trial or paid access.
    if (paywallOn()) {
      const wallet = await sessionWallet(req);
      if (!wallet) throw new UserError("Connect your wallet and sign in to run new lookups. Shared receipts are always free to view.", 401, "auth");
      const acc = await getAccount(wallet);
      if (acc.status === "none") throw new UserError("Start your free trial or subscribe to run new lookups.", 402, "pay");
      if (!(await useLookup(acc))) throw new UserError(`Daily limit reached (${acc.dailyLimit} lookups). Resets at midnight UTC.`, 429, "daily_limit");
    }

    const postSec = Math.floor(post.postTimeMs / 1000);
    const from = postSec - hours * 3600;
    const to = Math.min(postSec + hours * 3600, Math.floor(Date.now() / 1000));
    const addrs = wallets.map((w) => w.address);

    // All fetches in parallel; math happens in code after.
    const [walletTxs, mintTxs] = await Promise.all([
      Promise.all(addrs.map((a) => getTxsInWindow(a, from, to))),
      getTxsInWindow(ca, postSec, Math.min(postSec + 3600, to)).catch(() => []),
    ]);
    const trades = extractTrades(walletTxs.flat(), ca, addrs);
    const stats = computeStats(trades, postSec);
    const followers = followerEntry(mintTxs, ca, addrs, postSec);

    const receipt = {
      post, ca, hours, status: "ok",
      wallets: wallets.map(({ address, source, sourceUrl }) => ({ address, source, sourceUrl })),
      trades, stats, followers,
      generatedAt: Date.now(),
    };

    // Save it: final once the window has closed, otherwise refresh after 10 minutes.
    const windowClosed = to >= postSec + hours * 3600;
    try {
      if (windowClosed) await kv("SET", receiptKey, JSON.stringify(receipt));
      else await kv("SET", receiptKey, JSON.stringify(receipt), "EX", 600);
      if (windowClosed) await kv("SADD", k("kol", post.handle), receiptKey); // feeds the public scorecard later
    } catch {
      /* database not connected yet: receipt still returned, just not saved */
    }

    return res.status(200).json(receipt);
  } catch (e) {
    return sendError(res, e);
  }
}
