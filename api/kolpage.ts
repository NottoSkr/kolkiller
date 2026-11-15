// GET /api/kolpage?handle=x → wallets, holdings (% of supply), recent activity by coin. Saved 5 min.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { buildKolPage } from "./_lib/kolpage.js";
import { kv, k } from "./_lib/kv.js";
import { sendError, UserError } from "./_lib/http.js";
import { resolveHandle } from "./_lib/wallets.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const handle = resolveHandle(String(req.query.handle ?? ""));
    if (!/^[a-z0-9_]{1,15}$/.test(handle)) throw new UserError("Enter an X handle, like @somekol.");
    const key = k("kolpage3", handle);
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
