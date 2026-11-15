// GET /api/sender?address=<wallet>&mint=<coin> → facts about a wallet that sent someone free tokens:
// is it a KOL / the coin's creator, how old is it, who funded it first, and who else it sent this coin to.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { isAddress } from "./_lib/b58.js";
import { walletHistory, oldestSignatures, type RawTx } from "./_lib/history.js";
import { solBalance, rpc } from "./_lib/solana.js";
import { kolByWallet, kolProfile } from "./_lib/wallets.js";
import { kv, k } from "./_lib/kv.js";
import { sendError, UserError } from "./_lib/http.js";

const keyOf = (x: { pubkey: string } | string) => (typeof x === "string" ? x : x.pubkey);
const amt = (b: { uiTokenAmount: { amount: string; decimals: number } }) => Number(b.uiTokenAmount.amount) / 10 ** b.uiTokenAmount.decimals;

function who(address: string) {
  const h = kolByWallet(address);
  if (!h) return null;
  const p = kolProfile(h);
  const w = p?.wallets.find((x) => x.address === address);
  return { handle: h, name: p?.name ?? h, confidence: w?.confidence ?? "tracker-label" };
}

async function creatorOf(mint: string): Promise<string | null> {
  try {
    const a = await rpc<{ authorities?: { address: string }[]; creators?: { address: string }[] }>("getAsset", { id: mint });
    return a.creators?.[0]?.address ?? null;
  } catch {
    return null;
  }
}

/** First wallet that sent this address SOL (from its earliest transactions). */
function firstFunder(address: string, txs: RawTx[]) {
  for (const tx of txs) {
    const m = tx.meta;
    if (!m || m.err) continue;
    const keys = tx.transaction.message.accountKeys.map(keyOf);
    const i = keys.indexOf(address);
    if (i < 0) continue;
    const gain = (m.postBalances[i] - m.preBalances[i]) / 1e9;
    if (gain < 0.001) continue;
    let best = -1, bestDrop = 0;
    keys.forEach((kk, j) => {
      if (j === i) return;
      const drop = (m.preBalances[j] - m.postBalances[j]) / 1e9;
      if (drop > bestDrop) { bestDrop = drop; best = j; }
    });
    if (best >= 0) return { wallet: keys[best], sol: gain, time: tx.blockTime };
  }
  return null;
}

/** Everyone this address sent `mint` to (from its recent transactions in that coin). */
function recipients(address: string, mint: string, txs: RawTx[]) {
  const out = new Map<string, number>();
  for (const tx of txs) {
    const m = tx.meta;
    if (!m || m.err) continue;
    const delta = new Map<string, number>();
    for (const b of m.preTokenBalances ?? []) if (b.mint === mint && b.owner) delta.set(b.owner, (delta.get(b.owner) ?? 0) - amt(b));
    for (const b of m.postTokenBalances ?? []) if (b.mint === mint && b.owner) delta.set(b.owner, (delta.get(b.owner) ?? 0) + amt(b));
    if ((delta.get(address) ?? 0) >= 0) continue; // this wallet didn't send any
    // A plain send has no SOL coming back to the sender beyond fees; skip swaps.
    const keys = tx.transaction.message.accountKeys.map(keyOf);
    const i = keys.indexOf(address);
    if (i >= 0 && m.postBalances[i] - m.preBalances[i] > 1_000_000) continue;
    for (const [owner, d] of delta) if (owner !== address && d > 0) out.set(owner, (out.get(owner) ?? 0) + d);
  }
  return out;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const address = String(req.query.address ?? "").trim();
    const mint = String(req.query.mint ?? "").trim();
    if (!isAddress(address)) throw new UserError("Not a wallet address.");
    if (mint && !isAddress(mint)) throw new UserError("Not a coin address.");
    const key = k("sender1", address, mint || "-");
    const saved = await kv<string | null>("GET", key).catch(() => null);
    if (saved) return res.status(200).json({ ...JSON.parse(saved), cached: true });

    const [first, bal, early, coinTxs, creator] = await Promise.all([
      oldestSignatures(address, 1).catch(() => []),
      solBalance(address).catch(() => null),
      walletHistory(address, { sort: "asc", limit: 25, maxPages: 1 }).catch(() => [] as RawTx[]),
      mint ? walletHistory(address, { mint, sort: "desc", limit: 100, maxPages: 2 }).catch(() => [] as RawTx[]) : Promise.resolve([] as RawTx[]),
      mint ? creatorOf(mint) : Promise.resolve(null),
    ]);

    const funder = firstFunder(address, early);
    const sent = mint ? recipients(address, mint, coinTxs) : new Map<string, number>();
    const kolsReceived = [...sent.keys()].map((w) => ({ wallet: w, tokens: sent.get(w)!, kol: who(w) })).filter((x) => x.kol);

    const out = {
      address,
      mint: mint || null,
      kol: who(address),
      isCreator: !!creator && creator === address,
      firstSeen: first[0]?.blockTime ?? null,
      solBalance: bal,
      fundedBy: funder ? { ...funder, kol: who(funder.wallet), isCreator: !!creator && creator === funder.wallet } : null,
      sentThisCoin: mint
        ? { recipients: sent.size, tokens: [...sent.values()].reduce((a, b) => a + b, 0), complete: coinTxs.length < 200, kols: kolsReceived }
        : null,
    };
    await kv("SET", key, JSON.stringify(out), "EX", 600).catch(() => {});
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json(out);
  } catch (e) {
    return sendError(res, e);
  }
}
