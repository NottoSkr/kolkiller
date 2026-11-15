// GET /api/health → is each data connection working? (never returns keys)
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { ethConfigured, ethRpc } from "./_lib/eth.js";
import { kv, k } from "./_lib/kv.js";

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
  let storage = false;
  try {
    const t = String(Date.now());
    await kv("SET", k("health", "ping"), t, "EX", 60);
    storage = (await kv<string | null>("GET", k("health", "ping"))) === t;
  } catch {
    storage = false;
  }
  // Can the server read pump.fun's coin comments? (status only)
  let pumpfun: { status: number; sample?: string } = { status: 0 };
  try {
    const r = await fetch("https://frontend-api-v3.pump.fun/replies/pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn?limit=1&offset=0", {
      headers: { accept: "application/json" },
    });
    pumpfun = { status: r.status, sample: (await r.text()).slice(0, 300) };
  } catch (e) {
    pumpfun = { status: -1, sample: (e as Error).message };
  }
  let fomo: { status: number; sample?: string } = { status: 0 };
  try {
    const r = await fetch("https://prod-api.fomo.family/feed/token/thesis?tokenAddress=H74CYmXgMkYHYuSRsZt6RJb4NYp2u72Vw8BS5huApump&networkId=1399811149&threshold=1000", {
      headers: { accept: "application/json" },
    });
    fomo = { status: r.status, sample: (await r.text()).slice(0, 200) };
  } catch (e) {
    fomo = { status: -1, sample: (e as Error).message };
  }
  return res.status(200).json({ storage, pumpfun, fomo, solana: Boolean(process.env.HELIUS_API_KEY), eth });
}
