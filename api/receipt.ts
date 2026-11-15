// GET /api/receipt?post=<x link>&ca=<token mint>&hours=24
// Facts only: trades + timestamps + simple stats.
// Saved receipts are free for anyone (that's what shared links open).
// New lookups need a signed-in wallet with an active trial or paid plan.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { parsePostLink } from "./_lib/xpost.js";
import { confirmedWallets, kolProfile, resolveHandle } from "./_lib/wallets.js";
import { rowFrom, saveRow } from "./_lib/scorecard.js";
import { walletHistory } from "./_lib/history.js";
import { activityFrom, assetInfo } from "./_lib/kolpage.js";
import { balanceAfter, computeStats, extractTrades } from "./_lib/receipt.js";
import { kv, k } from "./_lib/kv.js";
import { sendError, sessionWallet, UserError } from "./_lib/http.js";
import { getAccount, paywallOn, useLookup } from "./_lib/access.js";

const SOLANA_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const LOOKBACK_DAYS = 30; // how far back to look for buys before the post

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
    if (!post) throw new UserError("A receipt needs the link to one X post (x.com/handle/status/123...), because the post time is what we check trades against. To see a KOL's wallets and holdings, use Look up a KOL below.");
    if (ca && !SOLANA_ADDR.test(ca)) throw new UserError("That doesn't look like a Solana token address.");

    // Free: no confirmed wallets means nothing to look up.
    const wallets = confirmedWallets(post.handle);
    const walletMap = kolProfile(post.handle)?.wallets ?? [];
    if (wallets.length === 0) {
      return res.status(200).json({ post, ca, status: "no_verified_wallets", wallets: [], walletMap, trades: [], stats: null });
    }

    // No CA given: list every coin their confirmed wallets traded from 6h before the post to the end of the window.
    if (!ca) {
      const postSec = Math.floor(post.postTimeMs / 1000);
      const to = Math.min(postSec + hours * 3600, Math.floor(Date.now() / 1000));
      const perWallet = await Promise.all(
        wallets.map((w) => walletHistory(w.address, { gte: postSec - 6 * 3600, lte: to, sort: "asc", maxPages: 3 }).catch(() => [])),
      );
      const coins = new Map<string, { mint: string; buysBefore: number; sellsAfter: number; trades: number; firstTime: number }>();
      perWallet.forEach((txs, i) => {
        for (const tx of txs) {
          const t = tx.blockTime ?? 0;
          for (const a of activityFrom([tx], wallets[i].address).values()) {
            if (a.buys + a.sells === 0) continue; // ignore free transfers (airdrop spam)
            const c = coins.get(a.mint) ?? { mint: a.mint, buysBefore: 0, sellsAfter: 0, trades: 0, firstTime: t };
            if (a.buys && t < postSec) c.buysBefore += a.buys;
            if (a.sells && t >= postSec) c.sellsAfter += a.sells;
            c.trades += a.buys + a.sells;
            c.firstTime = Math.min(c.firstTime, t);
            coins.set(a.mint, c);
          }
        }
      });
      const list = [...coins.values()].sort((a, b) => b.buysBefore - a.buysBefore || b.trades - a.trades).slice(0, 15);
      const info = await assetInfo(list.map((c) => c.mint)).catch(() => new Map());
      return res.status(200).json({
        post, ca: "", hours, status: "pick_token", wallets: [], walletMap, trades: [], stats: null,
        coins: list.map((c) => ({ ...c, symbol: info.get(c.mint)?.symbol ?? "", name: info.get(c.mint)?.name ?? "" })),
      });
    }

    // Free: already-generated receipt.
    const receiptKey = k("receipt", "v2", post.postId, ca, String(hours));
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
    const to = Math.min(postSec + hours * 3600, Math.floor(Date.now() / 1000));
    const addrs = wallets.map((w) => w.address);

    // Per wallet, in parallel: (a) every trade in this token from 30 days before the post to the end
    // of the window; (b) the last transaction in this token before the post, for exact holdings at post time.
    const perWallet = await Promise.all(
      addrs.map((a) =>
        Promise.all([
          walletHistory(a, { gte: postSec - LOOKBACK_DAYS * 86400, lte: to, mint: ca, sort: "asc", maxPages: 5 }),
          walletHistory(a, { lte: postSec - 1, mint: ca, sort: "desc", limit: 1, maxPages: 1 }),
        ]),
      ),
    );
    const trades = extractTrades(perWallet.flatMap(([h]) => h), ca, addrs);
    const heldAtPost = perWallet.reduce((s, [, last], i) => s + (last[0] ? balanceAfter(last[0], ca, new Set([addrs[i]])) : 0), 0);
    const stats = computeStats(trades, postSec, heldAtPost);
    const info = (await assetInfo([ca]).catch(() => new Map())).get(ca);
    const coin = { symbol: info?.symbol ?? "", name: info?.name ?? "" };

    const receipt = {
      post, ca, hours, lookbackDays: LOOKBACK_DAYS, status: "ok",
      wallets: wallets.map(({ address, confidence, sourceUrl }) => ({ address, confidence, sourceUrl })),
      walletMap,
      trades, stats, coin,
      generatedAt: Date.now(),
    };

    // Save it: final once the window has closed, otherwise refresh after 10 minutes.
    const windowClosed = to >= postSec + hours * 3600;
    try {
      if (windowClosed) await kv("SET", receiptKey, JSON.stringify(receipt));
      else await kv("SET", receiptKey, JSON.stringify(receipt), "EX", 600);
      // Every receipt feeds the KOL's public scorecard (updated again once the window closes).
      await saveRow(resolveHandle(post.handle), rowFrom({ post, ca, hours, stats, coin }, windowClosed));
    } catch {
      /* database not connected yet: receipt still returned, just not saved */
    }

    return res.status(200).json(receipt);
  } catch (e) {
    return sendError(res, e);
  }
}
