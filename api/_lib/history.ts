// Trade history via Helius getTransactionsForAddress (cheaper than the old Enhanced Transactions API).
// Docs: https://www.helius.dev/docs/rpc/gettransactionsforaddress
import { rpc } from "./solana.js";

export interface TokenBal {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string; decimals: number };
}

export interface RawTx {
  slot?: number;
  blockTime: number | null;
  meta: {
    err: unknown;
    fee: number;
    preBalances: number[];
    postBalances: number[];
    preTokenBalances?: TokenBal[];
    postTokenBalances?: TokenBal[];
  } | null;
  transaction: {
    signatures: string[];
    message: { accountKeys: ({ pubkey: string; signer: boolean } | string)[] };
  };
}

export interface HistoryOpts {
  gte?: number; // unix seconds
  lte?: number;
  mint?: string; // only transactions that move this token
  sort?: "asc" | "desc";
  limit?: number;
  maxPages?: number; // cost cap
  tokenAccounts?: boolean; // include the address's token accounts (default true; off for mint addresses)
}

export async function walletHistory(address: string, o: HistoryOpts): Promise<RawTx[]> {
  const limit = o.limit ?? 100;
  const out: RawTx[] = [];
  let paginationToken: string | null = null;
  for (let page = 0; page < (o.maxPages ?? 5); page++) {
    const filters: Record<string, unknown> = { status: "succeeded" };
    if (o.tokenAccounts !== false) filters.tokenAccounts = "balanceChanged";
    const blockTime: Record<string, number> = {};
    if (o.gte != null) blockTime.gte = o.gte;
    if (o.lte != null) blockTime.lte = o.lte;
    if (Object.keys(blockTime).length) filters.blockTime = blockTime;
    if (o.mint) filters.tokenTransfer = { mint: o.mint };

    const r: { data: RawTx[]; paginationToken: string | null } = await rpc("getTransactionsForAddress", [
      address,
      {
        transactionDetails: "full",
        encoding: "jsonParsed",
        maxSupportedTransactionVersion: 1,
        commitment: o.mint ? "finalized" : "confirmed", // Helius requires finalized for the token filter
        sortOrder: o.sort ?? "asc",
        limit,
        filters,
        ...(paginationToken ? { paginationToken } : {}),
      },
    ]);
    out.push(...r.data);
    paginationToken = r.paginationToken;
    if (!paginationToken || r.data.length < limit) break;
  }
  return out;
}

/** Oldest signatures for a wallet (trial wallet-age check). Cheap: signatures only. */
export async function oldestSignatures(address: string, limit: number): Promise<{ blockTime: number | null }[]> {
  const r = await rpc<{ data: { blockTime: number | null }[] }>("getTransactionsForAddress", [
    address,
    { transactionDetails: "signatures", sortOrder: "asc", limit, commitment: "confirmed" },
  ]);
  return r.data;
}

/** Cheap yes/no: has this wallet ever moved this token? (signatures only, 1 result) */
export async function walletTouchedMint(address: string, mint: string): Promise<boolean> {
  const r = await rpc<{ data: unknown[] }>("getTransactionsForAddress", [
    address,
    {
      transactionDetails: "signatures",
      sortOrder: "desc",
      limit: 1,
      commitment: "finalized",
      filters: { status: "succeeded", tokenAccounts: "balanceChanged", tokenTransfer: { mint } },
    },
  ]);
  return r.data.length > 0;
}
