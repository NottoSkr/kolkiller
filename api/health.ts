// GET /api/health → is each data connection working? (never returns keys)
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { ethConfigured, ethRpc } from "./_lib/eth.js";

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  let eth: { ok: boolean; block?: number; error?: string } = { ok: false, error: "ALCHEMY_API_KEY not set" };
  if (ethConfigured()) {
    try {
      eth = { ok: true, block: parseInt(await ethRpc<string>("eth_blockNumber"), 16) };
    } catch (e) {
      eth = { ok: false, error: (e as Error).message.replace(/[A-Za-z0-9_-]{20,}/g, "***") };
    }
  }
  return res.status(200).json({ solana: Boolean(process.env.HELIUS_API_KEY), eth });
}
