import type { VercelRequest, VercelResponse } from "@vercel/node";
import { kv, k } from "../_lib/kv.js";
import { sendError } from "../_lib/http.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const h = String(req.headers.authorization ?? "");
    const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
    if (/^[a-f0-9]{64}$/.test(token)) await kv("DEL", k("sess", token));
    return res.status(200).json({ ok: true });
  } catch (e) {
    return sendError(res, e);
  }
}
