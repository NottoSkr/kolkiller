// Helius Enhanced Transactions API (server-side only; key never reaches the browser).
// Docs: https://www.helius.dev/docs/api-reference/enhanced-transactions/gettransactionsbyaddress

export interface HeliusTokenTransfer {
  fromUserAccount: string | null;
  toUserAccount: string | null;
  mint: string;
  tokenAmount: number;
}

export interface HeliusAccountData {
  account: string;
  nativeBalanceChange: number; // lamports
}

export interface HeliusTx {
  signature: string;
  timestamp: number; // unix seconds
  type: string;
  source: string;
  feePayer: string;
  tokenTransfers?: HeliusTokenTransfer[];
  accountData?: HeliusAccountData[];
}

const BASE = "https://mainnet.helius-rpc.com/v0/addresses";
const MAX_PAGES = 5; // cost cap: at most 5 x 100 txs per address per lookup

/** A wallet's oldest transactions (used for the trial's wallet-age check). */
export async function getOldestTxs(address: string, limit: number): Promise<HeliusTx[]> {
  const key = process.env.HELIUS_API_KEY;
  if (!key) throw new Error("HELIUS_API_KEY is not set on the server");
  const params = new URLSearchParams({ "api-key": key, "sort-order": "asc", limit: String(limit) });
  const res = await fetch(`${BASE}/${address}/transactions?${params}`);
  if (!res.ok) throw new Error(`Helius ${res.status}`);
  return (await res.json()) as HeliusTx[];
}

export async function getTxsInWindow(address: string, fromSec: number, toSec: number): Promise<HeliusTx[]> {
  const key = process.env.HELIUS_API_KEY;
  if (!key) throw new Error("HELIUS_API_KEY is not set on the server");

  const out: HeliusTx[] = [];
  let after: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({
      "api-key": key,
      "sort-order": "asc",
      "gte-time": String(fromSec),
      "lte-time": String(toSec),
      limit: "100",
    });
    if (after) params.set("after-signature", after);
    const res = await fetch(`${BASE}/${address}/transactions?${params}`);
    if (!res.ok) throw new Error(`Helius ${res.status} for ${address.slice(0, 6)}…`);
    const batch = (await res.json()) as HeliusTx[];
    out.push(...batch);
    if (batch.length < 100) break;
    after = batch[batch.length - 1].signature;
  }
  return out;
}
