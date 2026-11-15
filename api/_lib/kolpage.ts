// KOL page: for each wallet on a KOL's map, current holdings (with % of supply) and recent trades grouped by coin.
import type { CoinHistory } from "./coinhistory.js";
import { coinHistory } from "./coinhistory.js";
import { rpc } from "./solana.js";
import { walletHistory, type RawTx, type TokenBal } from "./history.js";
import { extractTrades } from "./receipt.js";
import { kolProfile, CONFIRMED, type KolProfile } from "./wallets.js";

const WSOL = "So11111111111111111111111111111111111111112";
const STABLES = new Set(["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);
const keyOf = (k: { pubkey: string } | string) => (typeof k === "string" ? k : k.pubkey);
const amt = (b: TokenBal) => Number(b.uiTokenAmount.amount) / 10 ** b.uiTokenAmount.decimals;

interface DasAsset {
  id: string;
  content?: { metadata?: { name?: string; symbol?: string } };
  token_info?: { balance?: number; supply?: number; decimals?: number; price_info?: { total_price?: number; price_per_token?: number } };
}

export interface Holding {
  mint: string; symbol: string; name: string; amount: number; pctOfSupply: number | null; usdValue: number | null;
  history?: CoinHistory["summary"] & { createdByThem: boolean; txCount: number; complete: boolean };
}
export interface CoinActivity {
  mint: string; symbol: string; name: string;
  buys: number; sells: number; transfersIn: number; transfersOut: number;
  tokensBought: number; tokensSold: number; solSpent: number; solReceived: number; usdSpent: number; usdReceived: number;
  pctOfSupplyBought: number | null; firstTime: number; lastTime: number;
}

/** Fungible tokens a wallet holds (Helius DAS getAssetsByOwner). */
async function holdingsOf(owner: string): Promise<Holding[]> {
  const r = await rpc<{ items: DasAsset[] }>("getAssetsByOwner", {
    ownerAddress: owner,
    page: 1,
    limit: 1000,
    displayOptions: { showFungible: true, showZeroBalance: false, showNativeBalance: false },
  });
  return r.items
    .filter((a) => a.token_info?.balance && a.id !== WSOL && !STABLES.has(a.id))
    // Skip NFTs: whole-number tokens with a total supply of 1 (one-of-one collectibles, not coins).
    .filter((a) => !((a.token_info!.decimals ?? 0) === 0 && (a.token_info!.supply ?? 0) <= 1))
    .map((a) => {
      const d = a.token_info!.decimals ?? 0;
      const amount = (a.token_info!.balance ?? 0) / 10 ** d;
      const supply = (a.token_info!.supply ?? 0) / 10 ** d;
      return {
        mint: a.id,
        symbol: a.content?.metadata?.symbol ?? "",
        name: a.content?.metadata?.name ?? "",
        amount,
        pctOfSupply: supply > 0 ? (amount / supply) * 100 : null,
        usdValue: a.token_info!.price_info?.total_price ?? null,
      };
    })
    .sort((a, b) => (b.usdValue ?? 0) - (a.usdValue ?? 0) || (b.pctOfSupply ?? 0) - (a.pctOfSupply ?? 0));
}

/** Token supply + names for many mints in one call (DAS getAssetBatch). */
export async function assetInfo(mints: string[]): Promise<Map<string, { symbol: string; name: string; supply: number | null }>> {
  const out = new Map<string, { symbol: string; name: string; supply: number | null }>();
  for (let i = 0; i < mints.length; i += 1000) {
    const r = await rpc<(DasAsset | null)[]>("getAssetBatch", { ids: mints.slice(i, i + 1000) }).catch(() => []);
    for (const a of r) {
      if (!a) continue;
      const d = a.token_info?.decimals ?? 0;
      out.set(a.id, {
        symbol: a.content?.metadata?.symbol ?? "",
        name: a.content?.metadata?.name ?? "",
        supply: a.token_info?.supply != null ? a.token_info.supply / 10 ** d : null,
      });
    }
  }
  return out;
}

/** Per-coin trades for one wallet from its recent transactions. */
export function activityFrom(txs: RawTx[], owner: string): Map<string, Omit<CoinActivity, "symbol" | "name" | "pctOfSupplyBought">> {
  const out = new Map<string, Omit<CoinActivity, "symbol" | "name" | "pctOfSupplyBought">>();
  for (const tx of txs) {
    if (!tx.meta || tx.meta.err || !tx.blockTime) continue;
    const pre = new Map((tx.meta.preTokenBalances ?? []).map((b) => [b.accountIndex, b]));
    const post = new Map((tx.meta.postTokenBalances ?? []).map((b) => [b.accountIndex, b]));
    const tok = new Map<string, number>();
    let wsol = 0, usd = 0;
    for (const idx of new Set([...pre.keys(), ...post.keys()])) {
      const p = pre.get(idx), q = post.get(idx);
      const b = (q ?? p)!;
      if (b.owner !== owner) continue;
      const d = (q ? amt(q) : 0) - (p ? amt(p) : 0);
      if (b.mint === WSOL) wsol += d;
      else if (STABLES.has(b.mint)) usd += d;
      else tok.set(b.mint, (tok.get(b.mint) ?? 0) + d);
    }
    const moved = [...tok.entries()].filter(([, d]) => Math.abs(d) > 1e-12);
    if (!moved.length) continue;
    const keys = tx.transaction.message.accountKeys.map(keyOf);
    const i = keys.indexOf(owner);
    let sol = wsol + (i >= 0 ? ((tx.meta.postBalances[i] ?? 0) - (tx.meta.preBalances[i] ?? 0)) / 1e9 : 0);
    if (keys[0] === owner) sol += tx.meta.fee / 1e9;
    const single = moved.length === 1; // only attribute SOL/USD when one coin moved
    for (const [mint, d] of moved) {
      const a = out.get(mint) ?? {
        mint, buys: 0, sells: 0, transfersIn: 0, transfersOut: 0, tokensBought: 0, tokensSold: 0,
        solSpent: 0, solReceived: 0, usdSpent: 0, usdReceived: 0, firstTime: tx.blockTime, lastTime: tx.blockTime,
      };
      const paid = single && (Math.abs(sol) > 0.0005 || Math.abs(usd) > 0.05);
      if (d > 0) {
        if (paid) { a.buys++; a.tokensBought += d; a.solSpent += Math.max(0, -sol); a.usdSpent += Math.max(0, -usd); }
        else a.transfersIn++;
      } else {
        if (paid) { a.sells++; a.tokensSold += -d; a.solReceived += Math.max(0, sol); a.usdReceived += Math.max(0, usd); }
        else a.transfersOut++;
      }
      a.firstTime = Math.min(a.firstTime, tx.blockTime);
      a.lastTime = Math.max(a.lastTime, tx.blockTime);
      out.set(mint, a);
    }
  }
  return out;
}

export async function buildKolPage(handle: string, override?: KolProfile) {
  const profile = override ?? kolProfile(handle);
  if (!profile) return null;
  // Proven wallets first; tracker labels / disputed wallets after.
  const wallets = profile.wallets
    .filter((w) => w.confidence !== "funding-link")
    .sort((a, b) => Number(CONFIRMED.includes(b.confidence)) - Number(CONFIRMED.includes(a.confidence)));

  const perWallet = await Promise.all(
    wallets.map(async (w) => {
      const [holdings, txs] = await Promise.all([
        holdingsOf(w.address).catch(() => [] as Holding[]),
        walletHistory(w.address, { sort: "desc", limit: 100, maxPages: 2 }).catch(() => [] as RawTx[]),
      ]);
      // Summaries for the coins that matter most: top 12 by value plus every 5%+ holding (max 20).
      const byValue = [...holdings].sort((a, b) => (b.usdValue ?? 0) - (a.usdValue ?? 0)).slice(0, 12);
      const big = holdings.filter((h) => (h.pctOfSupply ?? 0) >= 5);
      const pick = [...new Map([...big, ...byValue].map((h) => [h.mint, h])).values()].slice(0, 20);
      await Promise.all(
        pick.map(async (h) => {
          const ch = await coinHistory(w.address, h.mint).catch(() => null);
          if (!ch) return;
          h.history = { ...ch.summary, createdByThem: ch.createdByThem, txCount: ch.rows.length, complete: ch.complete };
        }),
      );
      return { w, holdings, activity: activityFrom(txs, w.address), txCount: txs.length, oldest: txs.at(-1)?.blockTime ?? null };
    }),
  );

  const mints = [...new Set(perWallet.flatMap((p) => [...p.activity.keys()]))];
  const info = await assetInfo(mints);

  return {
    handle: profile.handle,
    name: profile.name,
    wallets: perWallet.map(({ w, holdings, activity, txCount, oldest }) => ({
      address: w.address,
      confidence: w.confidence,
      counted: CONFIRMED.includes(w.confidence),
      sourceUrl: w.sourceUrl,
      note: w.note,
      holdings: holdings.slice(0, 100),
      activity: [...activity.values()]
        .map((a) => {
          const i = info.get(a.mint);
          return {
            ...a,
            symbol: i?.symbol ?? "",
            name: i?.name ?? "",
            pctOfSupplyBought: i?.supply ? (a.tokensBought / i.supply) * 100 : null,
          };
        })
        // Real trades first; coins only received by transfer (often unsolicited airdrops) last.
        .sort((a, b) => Number(b.buys + b.sells > 0) - Number(a.buys + a.sells > 0) || b.lastTime - a.lastTime),
      activityCovers: { txs: txCount, since: oldest },
    })),
    generatedAt: Date.now(),
  };
}
