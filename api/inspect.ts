// GET /api/inspect?sig=<tx> → who signed/paid a transaction and which programs ran (read-only chain facts).
// GET /api/inspect?address=<wallet>&gte=<unix> → SOL sent out of a wallet since a time, with recipients.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { rpc } from "./_lib/solana.js";
import { isAddress } from "./_lib/b58.js";
import { walletHistory } from "./_lib/history.js";
import { sendError, UserError } from "./_lib/http.js";

type Key = { pubkey: string; signer: boolean } | string;
const keyOf = (k: Key) => (typeof k === "string" ? k : k.pubkey);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    res.setHeader("Cache-Control", "no-store");
    const sig = String(req.query.sig ?? "");
    if (sig) {
      if (!/^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(sig)) throw new UserError("Bad signature.");
      const tx = await rpc<{
        blockTime: number | null;
        meta: { err: unknown; logMessages?: string[] } | null;
        transaction: { message: { accountKeys: Key[]; instructions: { programId: string; parsed?: { type?: string; info?: Record<string, unknown> } }[] } };
      }>("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }]);
      const keys = tx.transaction.message.accountKeys;
      return res.status(200).json({
        blockTime: tx.blockTime,
        feePayer: keyOf(keys[0]),
        signers: keys.filter((k) => typeof k !== "string" && k.signer).map(keyOf),
        instructions: tx.transaction.message.instructions.map((i) => ({ program: i.programId, type: i.parsed?.type ?? null, info: i.parsed?.info ?? null })),
        failed: !!tx.meta?.err,
      });
    }
    const address = String(req.query.address ?? "");
    if (!isAddress(address)) throw new UserError("Pass sig= or address=.");
    const gte = Number(req.query.gte ?? 0) || undefined;
    const txs = await walletHistory(address, { gte, sort: "asc", limit: 100, maxPages: 3 });
    const out: { time: number | null; sig: string; sol: number; to: string; feePayer: string }[] = [];
    for (const t of txs) {
      const m = t.meta;
      if (!m || m.err) continue;
      const keys = t.transaction.message.accountKeys.map(keyOf);
      const i = keys.indexOf(address);
      if (i < 0) continue;
      const lost = (m.preBalances[i] - m.postBalances[i]) / 1e9;
      if (lost < 0.5) continue;
      let best = -1, gain = 0;
      keys.forEach((k, j) => {
        const g = (m.postBalances[j] - m.preBalances[j]) / 1e9;
        if (j !== i && g > gain) { gain = g; best = j; }
      });
      out.push({ time: t.blockTime, sig: t.transaction.signatures[0], sol: Math.round(lost * 1000) / 1000, to: best >= 0 ? keys[best] : "?", feePayer: keys[0] });
    }
    return res.status(200).json({ address, scanned: txs.length, solOut: out });
  } catch (e) {
    return sendError(res, e);
  }
}
