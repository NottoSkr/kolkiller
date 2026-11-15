// Coin lookup: creator, early/same-block buyers, proven insiders, KOL positions, recent flow.
// Facts only. "Insider" is used ONLY when on-chain proof exists: the buyer's wallet received SOL
// directly from the creator's wallet before its first buy (proof = that transfer's signature).
import { rpc } from "./solana.js";
import { walletHistory, walletTouchedMint, type RawTx, type TokenBal } from "./history.js";
import { extractTrades, type Quote } from "./receipt.js";
import { allKolWallets, CONFIRMED, type Confidence } from "./wallets.js";

const WSOL = "So11111111111111111111111111111111111111112";
const STABLES = new Set(["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);
const keyOf = (k: { pubkey: string } | string) => (typeof k === "string" ? k : k.pubkey);
const isSigner = (k: { pubkey: string; signer: boolean } | string) => (typeof k === "string" ? false : k.signer);
const amt = (b: TokenBal) => Number(b.uiTokenAmount.amount) / 10 ** b.uiTokenAmount.decimals;

interface Delta { tok: number; sol: number; usd: number }

/** Per-signer change in this token and in SOL/stables for one transaction (signers only, so pools are ignored). */
function signerDeltas(tx: RawTx, mint: string): Map<string, Delta> {
  const out = new Map<string, Delta>();
  if (!tx.meta || tx.meta.err) return out;
  const keys = tx.transaction.message.accountKeys;
  const signers = new Set(keys.filter(isSigner).map(keyOf));
  const get = (o: string) => out.get(o) ?? (out.set(o, { tok: 0, sol: 0, usd: 0 }), out.get(o)!);
  const pre = new Map((tx.meta.preTokenBalances ?? []).map((b) => [b.accountIndex, b]));
  const post = new Map((tx.meta.postTokenBalances ?? []).map((b) => [b.accountIndex, b]));
  for (const idx of new Set([...pre.keys(), ...post.keys()])) {
    const p = pre.get(idx), q = post.get(idx);
    const b = (q ?? p)!;
    if (!b.owner || !signers.has(b.owner)) continue;
    const d = (q ? amt(q) : 0) - (p ? amt(p) : 0);
    if (b.mint === mint) get(b.owner).tok += d;
    else if (b.mint === WSOL) get(b.owner).sol += d;
    else if (STABLES.has(b.mint)) get(b.owner).usd += d;
  }
  keys.forEach((k, i) => {
    const key = keyOf(k);
    if (signers.has(key) && out.has(key)) get(key).sol += ((tx.meta!.postBalances[i] ?? 0) - (tx.meta!.preBalances[i] ?? 0)) / 1e9;
  });
  const payer = keyOf(keys[0]);
  if (out.has(payer)) get(payer).sol += tx.meta.fee / 1e9;
  return out;
}

async function supplyOf(mint: string): Promise<{ supply: number; decimals: number }> {
  const r = await rpc<{ value: { uiAmountString: string; decimals: number } }>("getTokenSupply", [mint]);
  return { supply: Number(r.value.uiAmountString), decimals: r.value.decimals };
}

/** All holders (owner → amount) via Helius DAS getTokenAccounts. Capped for very large tokens. */
async function holdersOf(mint: string, decimals: number, maxPages = 10): Promise<{ map: Map<string, number>; complete: boolean; error?: string }> {
  const map = new Map<string, number>();
  for (let page = 1; page <= maxPages; page++) {
    // DAS methods take a params object, not an array.
    const r = await rpc<{ token_accounts: { owner: string; amount: number }[] }>("getTokenAccounts", { mint, limit: 1000, page });
    for (const a of r.token_accounts) map.set(a.owner, (map.get(a.owner) ?? 0) + a.amount / 10 ** decimals);
    if (r.token_accounts.length < 1000) return { map, complete: true };
  }
  return { map, complete: false };
}

/** SOL the creator sent to other wallets before (and up to 1h after) launch: recipient → transfer signature. */
async function creatorFunding(creator: string, launchSec: number): Promise<Map<string, string>> {
  const txs = await walletHistory(creator, { lte: launchSec + 3600, sort: "desc", limit: 100, maxPages: 2 }).catch(() => []);
  const out = new Map<string, string>();
  for (const tx of txs) {
    if (!tx.meta || tx.meta.err) continue;
    const keys = tx.transaction.message.accountKeys.map(keyOf);
    if (keys[0] !== creator) continue; // creator paid for (sent) this transaction
    const ci = keys.indexOf(creator);
    const creatorOut = (tx.meta.preBalances[ci] ?? 0) - (tx.meta.postBalances[ci] ?? 0);
    if (creatorOut <= tx.meta.fee) continue;
    keys.forEach((k, i) => {
      if (k === creator) return;
      const gained = (tx.meta!.postBalances[i] ?? 0) - (tx.meta!.preBalances[i] ?? 0);
      if (gained >= 0.01e9 && !out.has(k)) out.set(k, tx.transaction.signatures[0]); // ≥0.01 SOL
    });
  }
  return out;
}

async function mapLimit<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

export interface EarlyBuyer {
  wallet: string;
  slot: number;
  sameBlockAsCreate: boolean;
  tokensBought: number;
  pctOfSupplyBought: number;
  holdingNow: number;
  pctOfSupplyNow: number;
  insiderProofTx: string | null; // creator → this wallet SOL transfer
  kol: string | null;
}

export interface KolPosition {
  handle: string;
  name?: string;
  wallet: string;
  confidence: Confidence;
  counted: boolean; // confirmed (not just a tracker label)
  bought: Quote | null;
  sold: Quote | null;
  receivedByTransfer: number;
  sentByTransfer: number;
  txCount: number;
  historyError?: string;
  firstBuyTime: number | null;
  holdingNow: number;
  pctOfSupplyNow: number;
}

export async function analyzeCoin(mint: string) {
  const now = Math.floor(Date.now() / 1000);
  const { supply, decimals } = await supplyOf(mint);

  // Earliest transactions touching the mint: creation + first buyers.
  const [early, recent, holders] = await Promise.all([
    walletHistory(mint, { sort: "asc", limit: 100, maxPages: 1, tokenAccounts: false }),
    walletHistory(mint, { gte: now - 3600, sort: "desc", limit: 100, maxPages: 3, tokenAccounts: false }),
    holdersOf(mint, decimals).catch((e: Error) => ({ map: new Map<string, number>(), complete: false, error: e.message })),
  ]);
  const created = early.find((t) => t.meta && !t.meta.err);
  const creator = created ? keyOf(created.transaction.message.accountKeys[0]) : null;
  const createSlot = created?.slot ?? null;
  const launchTime = created?.blockTime ?? null;
  const pct = (x: number) => (supply > 0 ? (x / supply) * 100 : 0);

  // KOL wallets: which ones ever touched this token (cheap check), then their full trades.
  const kolWallets = allKolWallets();
  const started = Date.now();
  const touched = await mapLimit(kolWallets, 6, (k) => {
    if (holders.map.has(k.wallet.address)) return Promise.resolve(true);
    // Per-wallet history check only for proven wallets, and only within a time budget.
    if (!CONFIRMED.includes(k.wallet.confidence) || Date.now() - started > 25_000) return Promise.resolve(false);
    return walletTouchedMint(k.wallet.address, mint).catch(() => false);
  });
  const kolHits = kolWallets.filter((_, i) => touched[i]);
  const kolByWallet = new Map(kolWallets.map((k) => [k.wallet.address, k.handle]));
  const kols: KolPosition[] = await mapLimit(kolHits, 3, async (k) => {
    let historyError: string | undefined;
    const txs = await walletHistory(k.wallet.address, { mint, sort: "desc", maxPages: 2 }).catch((e: Error) => {
      historyError = e.message;
      return [];
    });
    const trades = extractTrades(txs, mint, [k.wallet.address]);
    const sum = (side: "buy" | "sell" | "transfer_in" | "transfer_out") => {
      const xs = trades.filter((t) => t.side === side);
      return xs.length ? xs.reduce((q, t) => ({ tokens: q.tokens + t.tokenAmount, sol: q.sol + t.sol, usd: q.usd + t.usd }), { tokens: 0, sol: 0, usd: 0 }) : null;
    };
    const holdingNow = holders.map.get(k.wallet.address) ?? 0;
    return {
      handle: k.handle, name: k.name, wallet: k.wallet.address, confidence: k.wallet.confidence,
      counted: CONFIRMED.includes(k.wallet.confidence),
      bought: sum("buy"), sold: sum("sell"),
      receivedByTransfer: sum("transfer_in")?.tokens ?? 0, sentByTransfer: sum("transfer_out")?.tokens ?? 0,
      txCount: txs.length, historyError,
      firstBuyTime: trades.find((t) => t.side === "buy")?.time ?? null,
      holdingNow, pctOfSupplyNow: pct(holdingNow),
    };
  });

  // Early buyers: first 3 slots after creation (incl. the creation block).
  const buyers = new Map<string, { slot: number; tok: number }>();
  if (createSlot != null) {
    for (const tx of early) {
      if (tx.slot == null || tx.slot > createSlot + 2) continue;
      for (const [owner, d] of signerDeltas(tx, mint)) {
        if (d.tok <= 0 || owner === creator) continue;
        const b = buyers.get(owner) ?? { slot: tx.slot, tok: 0 };
        b.tok += d.tok;
        buyers.set(owner, b);
      }
    }
  }
  const funding = creator && launchTime && buyers.size ? await creatorFunding(creator, launchTime) : new Map<string, string>();
  const earlyBuyers: EarlyBuyer[] = [...buyers.entries()]
    .map(([wallet, b]) => {
      const holdingNow = holders.map.get(wallet) ?? 0;
      return {
        wallet, slot: b.slot, sameBlockAsCreate: b.slot === createSlot,
        tokensBought: b.tok, pctOfSupplyBought: pct(b.tok),
        holdingNow, pctOfSupplyNow: pct(holdingNow),
        insiderProofTx: funding.get(wallet) ?? null,
        kol: kolByWallet.get(wallet) ?? null,
      };
    })
    .sort((a, b) => b.tokensBought - a.tokensBought)
    .slice(0, 30);

  // Airdrops: tokens the creator sent to other wallets with no payment (provable insider link).
  const airdrops: { to: string; tokens: number; pctOfSupply: number; holdingNow: number; tx: string; time: number | null; kol: string | null }[] = [];
  if (creator) {
    const ctxs = await walletHistory(creator, { mint, sort: "asc", maxPages: 2 }).catch(() => []);
    for (const t of ctxs) {
      if (!t.meta || t.meta.err) continue;
      const pre = new Map((t.meta.preTokenBalances ?? []).map((b) => [b.accountIndex, b]));
      const post = new Map((t.meta.postTokenBalances ?? []).map((b) => [b.accountIndex, b]));
      const delta = new Map<string, number>();
      for (const idx of new Set([...pre.keys(), ...post.keys()])) {
        const p = pre.get(idx), q = post.get(idx);
        const b = (q ?? p)!;
        if (b.mint !== mint || !b.owner) continue;
        delta.set(b.owner, (delta.get(b.owner) ?? 0) + (q ? amt(q) : 0) - (p ? amt(p) : 0));
      }
      const creatorOut = -(delta.get(creator) ?? 0);
      if (creatorOut <= 0) continue;
      // Only plain sends: the creator's SOL didn't go up (not a sale) and the recipient isn't a signer.
      const keys = t.transaction.message.accountKeys;
      const ci = keys.map(keyOf).indexOf(creator);
      const creatorSol = ci >= 0 ? (t.meta.postBalances[ci] ?? 0) - (t.meta.preBalances[ci] ?? 0) + (keyOf(keys[0]) === creator ? t.meta.fee : 0) : 0;
      if (creatorSol > 0.001e9) continue;
      const signers = new Set(keys.filter(isSigner).map(keyOf));
      for (const [owner, d] of delta) {
        if (owner === creator || d <= 0 || signers.has(owner)) continue;
        airdrops.push({ to: owner, tokens: d, pctOfSupply: pct(d), holdingNow: holders.map.get(owner) ?? 0, tx: t.transaction.signatures[0], time: t.blockTime, kol: kolByWallet.get(owner) ?? null });
      }
    }
    airdrops.sort((a, b) => b.tokens - a.tokens);
  }

  // Creator: what they bought at launch and hold now.
  let creatorBought = 0;
  if (created && creator) creatorBought = Math.max(0, signerDeltas(created, mint).get(creator)?.tok ?? 0);
  const creatorNow = creator ? holders.map.get(creator) ?? 0 : 0;

  // Flow over the last hour (signers' buys vs sells).
  let buySol = 0, sellSol = 0, buyUsd = 0, sellUsd = 0;
  const buyersSet = new Set<string>(), sellersSet = new Set<string>();
  let oldest = now;
  for (const tx of recent) {
    if (tx.blockTime) oldest = Math.min(oldest, tx.blockTime);
    for (const [owner, d] of signerDeltas(tx, mint)) {
      if (Math.abs(d.tok) < 1e-12) continue;
      if (d.tok > 0) { buySol += Math.max(0, -d.sol); buyUsd += Math.max(0, -d.usd); buyersSet.add(owner); }
      else { sellSol += Math.max(0, d.sol); sellUsd += Math.max(0, d.usd); sellersSet.add(owner); }
    }
  }
  const flowCoversFullHour = recent.length < 300;

  return {
    mint, supply, decimals,
    creator: creator ? {
      wallet: creator, createSignature: created!.transaction.signatures[0], launchTime,
      boughtAtLaunch: creatorBought, pctBoughtAtLaunch: pct(creatorBought),
      holdingNow: creatorNow, pctOfSupplyNow: pct(creatorNow),
      kol: kolByWallet.get(creator) ?? null,
    } : null,
    earlyBuyers,
    sameBlockTotals: {
      wallets: earlyBuyers.filter((b) => b.sameBlockAsCreate).length,
      pctBought: earlyBuyers.filter((b) => b.sameBlockAsCreate).reduce((s, b) => s + b.pctOfSupplyBought, 0),
      pctHeldNow: earlyBuyers.filter((b) => b.sameBlockAsCreate).reduce((s, b) => s + b.pctOfSupplyNow, 0),
    },
    insiders: earlyBuyers.filter((b) => b.insiderProofTx).length,
    kols: kols.sort((a, b) => Number(b.counted) - Number(a.counted) || b.holdingNow - a.holdingNow),
    kolWalletsChecked: kolWallets.length,
    kolCheckNote: "Proven KOL wallets are checked for any past trade. Tracker-labeled wallets are only found if they still hold.",
    airdrops,
    flow: {
      windowMinutes: flowCoversFullHour ? 60 : Math.round((now - oldest) / 60),
      buySol, sellSol, netSol: buySol - sellSol, buyUsd, sellUsd,
      buyers: buyersSet.size, sellers: sellersSet.size, txs: recent.length,
    },
    holders: { count: holders.map.size, complete: holders.complete, error: "error" in holders ? holders.error : undefined },
    generatedAt: Date.now(),
  };
}
