// Full history of one wallet in one coin: every buy, sell and transfer, plus a summary.
import { walletHistory, type RawTx, type TokenBal } from "./history.js";
import { extractTrades, type Trade } from "./receipt.js";

const keyOf = (k: { pubkey: string } | string) => (typeof k === "string" ? k : k.pubkey);
const amt = (b: TokenBal) => Number(b.uiTokenAmount.amount) / 10 ** b.uiTokenAmount.decimals;

export interface HistoryRow extends Trade {
  counterparty: string | null; // for transfers: who sent / received the tokens
  signedBy: string; // who paid/signed the transaction
  signedByWallet: boolean; // false = someone else moved it (e.g. a token whose creator can move it out of any wallet)
  balanceAfter: number; // this wallet's balance in the coin after the tx
}

export interface CoinHistory {
  wallet: string;
  mint: string;
  creator: string | null;
  createdByThem: boolean;
  rows: HistoryRow[]; // oldest → newest
  complete: boolean; // false if the wallet had more history than we fetched
  summary: {
    bought: number; boughtSol: number; boughtUsd: number;
    sold: number; soldSol: number; soldUsd: number;
    receivedFree: number; sentOut: number;
    avgEntrySol: number | null; avgExitSol: number | null;
    realizedSol: number; // SOL in from sells minus SOL out for buys
    firstTime: number | null; lastTime: number | null;
    freeFrom: { wallet: string; tokens: number; isCreator: boolean }[];
  };
}

const MAX_PAGES = 10; // up to 1,000 transactions in this coin

export async function coinHistory(wallet: string, mint: string): Promise<CoinHistory> {
  const [txs, first] = await Promise.all([
    walletHistory(wallet, { mint, sort: "asc", maxPages: MAX_PAGES }),
    walletHistory(mint, { sort: "asc", limit: 1, maxPages: 1, tokenAccounts: false }).catch(() => [] as RawTx[]),
  ]);
  const creator = first[0] ? keyOf(first[0].transaction.message.accountKeys[0]) : null;
  const trades = extractTrades(txs, mint, [wallet]);
  const bySig = new Map(txs.map((t) => [t.transaction.signatures[0], t]));

  const rows: HistoryRow[] = trades.map((t) => {
    const tx = bySig.get(t.signature);
    let counterparty: string | null = null;
    let balanceAfter = 0;
    for (const b of tx?.meta?.postTokenBalances ?? []) if (b.mint === mint && b.owner === wallet) balanceAfter += amt(b);
    if (tx && (t.side === "transfer_in" || t.side === "transfer_out")) {
      // The other side of the transfer: whoever's balance in this coin moved the opposite way the most.
      const pre = new Map((tx.meta?.preTokenBalances ?? []).map((b) => [b.accountIndex, b]));
      let best = 0;
      for (const q of tx.meta?.postTokenBalances ?? []) {
        if (q.mint !== mint || !q.owner || q.owner === wallet) continue;
        const p = pre.get(q.accountIndex);
        const d = amt(q) - (p ? amt(p) : 0);
        const toward = t.side === "transfer_in" ? -d : d;
        if (toward > best) { best = toward; counterparty = q.owner; }
      }
      for (const p of tx.meta?.preTokenBalances ?? []) {
        // sender's token account fully emptied/closed won't appear in post balances
        if (t.side !== "transfer_in" || counterparty || p.mint !== mint || !p.owner || p.owner === wallet) continue;
        counterparty = p.owner;
      }
    }
    const keys = tx?.transaction.message.accountKeys ?? [];
    const signers = keys.filter((k) => typeof k !== "string" && k.signer).map(keyOf);
    const signedBy = keys[0] ? keyOf(keys[0]) : "";
    return { ...t, counterparty, balanceAfter, signedBy, signedByWallet: signers.length === 0 || signers.includes(wallet) };
  });

  const sum = (side: Trade["side"], k: "tokenAmount" | "sol" | "usd") => rows.filter((r) => r.side === side).reduce((a, r) => a + r[k], 0);
  const bought = sum("buy", "tokenAmount"), boughtSol = sum("buy", "sol"), boughtUsd = sum("buy", "usd");
  const sold = sum("sell", "tokenAmount"), soldSol = sum("sell", "sol"), soldUsd = sum("sell", "usd");
  const free = new Map<string, number>();
  for (const r of rows) if (r.side === "transfer_in") free.set(r.counterparty ?? "unknown", (free.get(r.counterparty ?? "unknown") ?? 0) + r.tokenAmount);

  return {
    wallet, mint, creator, createdByThem: creator === wallet,
    rows,
    complete: txs.length < MAX_PAGES * 100,
    summary: {
      bought, boughtSol, boughtUsd, sold, soldSol, soldUsd,
      receivedFree: sum("transfer_in", "tokenAmount"),
      sentOut: sum("transfer_out", "tokenAmount"),
      avgEntrySol: bought > 0 && boughtSol > 0 ? boughtSol / bought : null,
      avgExitSol: sold > 0 && soldSol > 0 ? soldSol / sold : null,
      realizedSol: soldSol - boughtSol,
      firstTime: rows[0]?.time ?? null,
      lastTime: rows.at(-1)?.time ?? null,
      freeFrom: [...free.entries()]
        .map(([w, tokens]) => ({ wallet: w, tokens, isCreator: w === creator }))
        .sort((a, b) => b.tokens - a.tokens)
        .slice(0, 10),
    },
  };
}
