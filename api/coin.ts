// GET /api/coin?ca=<token mint> → creator, early/same-block buyers, proven insiders, KOL positions, last-hour flow.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { analyzeCoin } from "./_lib/coin.js";
import { kv, k } from "./_lib/kv.js";
import { sendError, sessionWallet, UserError } from "./_lib/http.js";
import { getAccount, paywallOn, useLookup } from "./_lib/access.js";
import { isAddress } from "./_lib/b58.js";

const hits = new Map<string, { n: number; reset: number }>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now > h.reset) {
    hits.set(ip, { n: 1, reset: now + 60_000 });
    return false;
  }
  return ++h.n > 6;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const ca = String(req.query.ca ?? "").trim();
    if (!isAddress(ca)) throw new UserError("That doesn't look like a Solana token address.");

    // Saved result from the last 3 minutes is free and instant.
    const key = k("coin", ca);
    const saved = await kv<string | null>("GET", key).catch(() => null);
    if (saved) return res.status(200).json({ ...JSON.parse(saved), cached: true });

    const ip = String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim() || "unknown";
    if (rateLimited(ip)) throw new UserError("Slow down: too many coin lookups. Try again in a minute.", 429);
    if (paywallOn()) {
      const wallet = await sessionWallet(req);
      if (!wallet) throw new UserError("Connect your wallet and sign in to run lookups.", 401, "auth");
      const acc = await getAccount(wallet);
      if (acc.status === "none") throw new UserError("Start your free trial or subscribe to run lookups.", 402, "pay");
      if (!(await useLookup(acc))) throw new UserError(`Daily limit reached (${acc.dailyLimit} lookups).`, 429, "daily_limit");
    }

    const result = await analyzeCoin(ca);
    await kv("SET", key, JSON.stringify(result), "EX", 180).catch(() => {});
    return res.status(200).json(result);
  } catch (e) {
    return sendError(res, e);
  }
}
