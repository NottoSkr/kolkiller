// GET /api/kolpage?handle=x → wallets, holdings (% of supply), recent activity by coin. Saved 5 min.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { buildKolPage } from "./_lib/kolpage.js";
import { kv, k } from "./_lib/kv.js";
import { sendError, UserError } from "./_lib/http.js";
import { resolveHandle, kolByWallet } from "./_lib/wallets.js";
import { isAddress } from "./_lib/b58.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const raw = String(req.query.handle ?? "").trim();
    // A wallet address: show the KOL it belongs to, or the wallet alone if it isn't on the map.
    if (isAddress(raw)) {
      const owner = kolByWallet(raw);
      if (owner) return res.status(200).json({ redirect: owner, wallet: raw });
      const key = k("walletpage1", raw);
      const saved = await kv<string | null>("GET", key).catch(() => null);
      if (saved) return res.status(200).json({ ...JSON.parse(saved), cached: true });
      const page = await buildKolPage("", {
        handle: "", name: "Wallet not on the KOL map",
        wallets: [{ address: raw, confidence: "unlinked", sourceUrl: `https://solscan.io/account/${raw}`, addedAt: "", note: "Not linked to any KOL we track." }],
      });
      const out = { ...page, unknown: true };
      await kv("SET", key, JSON.stringify(out), "EX", 300).catch(() => {});
      return res.status(200).json(out);
    }
    const handle = resolveHandle(raw);
    if (!/^[a-z0-9_]{1,15}$/.test(handle)) throw new UserError("Enter an X handle (like @somekol) or a Solana wallet address.");
    const key = k("kolpage4", handle);
    const saved = await kv<string | null>("GET", key).catch(() => null);
    if (saved) return res.status(200).json({ ...JSON.parse(saved), cached: true });
    const page = await buildKolPage(handle);
    if (!page) return res.status(404).json({ error: `@${handle} isn't on the KOL map yet.` });
    await kv("SET", key, JSON.stringify(page), "EX", 300).catch(() => {});
    return res.status(200).json(page);
  } catch (e) {
    return sendError(res, e);
  }
}
