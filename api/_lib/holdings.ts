// A wallet's current token holdings with % of each token's supply (Helius DAS getAssetsByOwner).
import { rpc } from "./solana.js";

export interface Holding {
  mint: string;
  symbol: string | null;
  name: string | null;
  amount: number;
  pctOfSupply: number | null;
  valueUsd: number | null;
}

interface DasItem {
  id: string;
  interface: string;
  content?: { metadata?: { name?: string; symbol?: string } };
  token_info?: { balance?: number; supply?: number; decimals?: number; symbol?: string; price_info?: { total_price?: number } };
}

export async function holdingsOf(owner: string, maxPages = 3): Promise<Holding[]> {
  const out: Holding[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const r = await rpc<{ items: DasItem[] }>("getAssetsByOwner", {
      ownerAddress: owner,
      page,
      limit: 1000,
      displayOptions: { showFungible: true, showZeroBalance: false },
    });
    for (const it of r.items) {
      const t = it.token_info;
      if (!t?.balance || !t.decimals && t.decimals !== 0) continue;
      if (it.interface !== "FungibleToken" && it.interface !== "FungibleAsset") continue;
      // Skip NFTs: whole-number tokens with a total supply of 1 (one-of-one items, not coins).
      if ((t.decimals ?? 0) === 0 && (t.supply ?? 0) <= 1) continue;
      const amount = t.balance / 10 ** (t.decimals ?? 0);
      out.push({
        mint: it.id,
        symbol: t.symbol ?? it.content?.metadata?.symbol ?? null,
        name: it.content?.metadata?.name ?? null,
        amount,
        pctOfSupply: t.supply ? (t.balance / t.supply) * 100 : null,
        valueUsd: t.price_info?.total_price ?? null,
      });
    }
    if (r.items.length < 1000) break;
  }
  return out.sort((a, b) => (b.pctOfSupply ?? 0) - (a.pctOfSupply ?? 0));
}
