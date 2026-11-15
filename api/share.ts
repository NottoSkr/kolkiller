// GET /r/<id> → a page X can preview (title + receipt image), which opens the live receipt.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { loadReceipt, parseId, factLines } from "./_lib/receiptload.js";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const id = String(req.query.id ?? "");
  const p = parseId(id);
  if (!p) return res.redirect(302, "/");
  const r = await loadReceipt(id);
  const handle = r?.post.handle ?? "x";
  const target = `/?post=${encodeURIComponent(`https://x.com/${handle}/status/${p.postId}`)}&ca=${p.ca}&hours=${p.hours}`;
  if (!r) return res.redirect(302, target);
  const sym = r.coin?.symbol ? `$${r.coin.symbol}` : "this coin";
  const title = `Receipt: @${handle} on ${sym}`;
  const desc = factLines(r).join(" · ") + ". On-chain facts from KOL Killer.";
  const img = `https://kolkiller.app/api/og?id=${encodeURIComponent(id)}`;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=300");
  return res.status(200).send(`<!doctype html><html><head><meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${img}">
<meta property="og:url" content="https://kolkiller.app/r/${esc(id)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${img}">
<meta http-equiv="refresh" content="0;url=${esc(target)}">
</head><body><a href="${esc(target)}">Open the receipt</a><script>location.replace(${JSON.stringify(target)})</script></body></html>`);
}
