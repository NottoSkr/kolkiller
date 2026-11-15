// GET /api/og?id=<receipt id> → 1200x630 PNG receipt for link previews on X.
// Built with @vercel/og (Satori) using plain element objects (no JSX needed).
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { ImageResponse } from "@vercel/og";
import { loadReceipt, factLines } from "./_lib/receiptload.js";

type El = { type: string; props: Record<string, unknown> };
const h = (type: string, style: Record<string, unknown>, ...children: (El | string)[]): El => ({
  type,
  props: { style: { display: "flex", ...style }, children: children.length === 1 ? children[0] : children },
});

let bungee: ArrayBuffer | null = null;
async function font() {
  if (bungee) return bungee;
  const css = await (await fetch("https://fonts.googleapis.com/css2?family=Bungee", { headers: { "User-Agent": "Mozilla/4.0" } })).text();
  const url = /src: url\(([^)]+)\)/.exec(css)?.[1];
  bungee = url ? await (await fetch(url)).arrayBuffer() : null;
  return bungee;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const r = await loadReceipt(String(req.query.id ?? ""));
  const handle = r?.post.handle ?? "kol";
  const sym = r?.coin?.symbol ? `$${r.coin.symbol}` : "THE COIN";
  const lines = r ? factLines(r) : ["Run a receipt at kolkiller.app"];
  const when = r ? new Date(r.post.postTimeMs).toUTCString().replace(" GMT", " UTC") : "";
  const f = await font().catch(() => null);
  const display = f ? "Bungee" : "sans-serif";

  const paper = h(
    "div",
    { flexDirection: "column", background: "#fffcef", color: "#1c0c33", width: 760, padding: "36px 44px", borderRadius: 8, boxShadow: "0 30px 60px rgba(0,0,0,0.5)" },
    h("div", { fontFamily: display, fontSize: 30 }, "ON-CHAIN RECEIPT"),
    h("div", { fontSize: 22, color: "#5d4a7d", marginTop: 6 }, `@${handle} posted ${sym} · ${when}`),
    h("div", { borderTop: "3px dashed #c9bfa8", margin: "22px 0 10px" }),
    ...lines.map((l) => h("div", { fontSize: 36, fontWeight: 700, margin: "10px 0" }, l)),
    h("div", { borderTop: "3px dashed #c9bfa8", margin: "16px 0 12px" }),
    h("div", { fontSize: 18, color: "#7a6898" }, "Counted wallets only: posted or linked by them. Facts, not intent."),
  );

  const root = h(
    "div",
    { width: 1200, height: 630, background: "#1c0c33", alignItems: "center", justifyContent: "space-between", padding: "0 70px", fontFamily: "sans-serif" },
    h(
      "div",
      { flexDirection: "column", width: 300 },
      h("div", { fontFamily: display, fontSize: 64, background: "#ffe14d", color: "#1c0c33", padding: "10px 18px 4px", border: "5px solid #000", boxShadow: "8px 8px 0 #000", transform: "rotate(-4deg)", lineHeight: 1 }, "KOL"),
      h("div", { fontFamily: display, fontSize: 64, background: "#ffe14d", color: "#1c0c33", padding: "10px 18px 4px", border: "5px solid #000", boxShadow: "8px 8px 0 #000", transform: "rotate(-4deg)", marginTop: 14, lineHeight: 1 }, "KILLER"),
      h("div", { color: "#c9b5ea", fontSize: 24, marginTop: 34 }, "kolkiller.app"),
    ),
    paper,
  );

  const img = new ImageResponse(root as never, {
    width: 1200,
    height: 630,
    fonts: f ? [{ name: "Bungee", data: f, weight: 400, style: "normal" }] : undefined,
  });
  const buf = Buffer.from(await img.arrayBuffer());
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, s-maxage=86400, max-age=3600");
  return res.status(200).send(buf);
}
