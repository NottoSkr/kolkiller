# KOL Killer

Receipts on Solana KOL calls. Paste an X post link + token CA and see what the KOL's confirmed wallets did before and after the post. Facts only: trades and timestamps, no accusations.

## Stack
Vite + React + TypeScript + Tailwind (v4), Vercel serverless functions in `api/`.

## How it works
1. Post time comes from the X link itself (snowflake ID → timestamp). No X API.
2. The KOL's wallet-link map is in `api/_lib/wallets.ts`. Only "self-posted" and "public-attribution" wallets are used in receipts.
3. `api/receipt.ts` pulls those wallets' trades in that token (30 days before the post to the end of the window) with Helius `getTransactionsForAddress`, filtered to the token.
4. `api/_lib/receipt.ts` reads each trade from balance changes: fees and token-account rent excluded, SOL/USDC/USDT legs counted, moves between the KOL's own wallets cancel, no-payment moves labeled transfers.
5. Receipts are saved in Upstash (`kk:` keys). Saved receipts are free to view.

## Setup
- Vercel → Project → Settings → Environment Variables → add `HELIUS_API_KEY` (server-side only, no `VITE_` prefix).
- Local: `npm install`, then `vercel dev` (runs the app and the `api/` functions).

## Adding a KOL wallet
Every wallet needs a public proof link (`sourceUrl`) and a confidence level:
- `self-posted`: the KOL posted it themselves (best)
- `public-attribution`: clearly and publicly tied to them
- `linked-account`: the wallet's owner linked this X account to it (e.g. pump.fun profile's linked X). Counted.
- `tracker-label`: a third-party tracker (Kolscan) labels it. Shown on the map, never counted.
- `funding-link`: only connected by funding. Shown on the map, never called theirs, never counted.

Hand-added wallets go in `MANUAL_KOLS` in `api/_lib/wallets.ts`. The imported list is generated:
`data/kolscan-*.txt` + `data/pumpfun-x-links-*.txt` → `python3 scripts/build-kol-list.py` → `api/_data/kolwallets.ts`.

## Next up
- Public KOL scorecard (needs a small database, e.g. Upstash Redis)
- Shareable image for the receipt card (OG image)
- Better follower-entry data
