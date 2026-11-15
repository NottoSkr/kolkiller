import type { VercelRequest, VercelResponse } from "@vercel/node";
import { kv, k } from "./kv.js";

/** Error whose message is safe to show the user. */
export class UserError extends Error {
  constructor(message: string, public status = 400, public code?: string) {
    super(message);
  }
}

/** Wallet address for the signed-in session, or null. */
export async function sessionWallet(req: VercelRequest): Promise<string | null> {
  const h = String(req.headers.authorization ?? "");
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  return kv<string | null>("GET", k("sess", token));
}

export async function requireWallet(req: VercelRequest): Promise<string> {
  const w = await sessionWallet(req);
  if (!w) throw new UserError("Please connect your wallet and sign in.", 401, "auth");
  return w;
}

export function sendError(res: VercelResponse, e: unknown) {
  if (e instanceof UserError) return res.status(e.status).json({ error: e.message, code: e.code });
  console.error(e);
  return res.status(500).json({ error: (e as Error).message || "Something went wrong" });
}

export function body<T>(req: VercelRequest): T {
  const b = req.body;
  if (typeof b === "string") {
    try {
      return JSON.parse(b) as T;
    } catch {
      return {} as T;
    }
  }
  return (b ?? {}) as T;
}
