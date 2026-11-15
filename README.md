# KOL Killer

Receipts on Solana KOL calls. Paste an X post link + token CA and see if the KOL bought before the post and sold into their followers' buys. Facts only: trades and timestamps, no accusations.

## Stack
Vite + React + TypeScript + Tailwind (v4), Vercel serverless functions in `api/`.

## How it works
1. Post time comes from the X link itself (snowflake ID → timestamp). No X API.
2. The KOL's **verified** wallets come from `api/_lib/wallets.ts` (each with a source link).
3. `api/receipt.ts` pulls those wallets' transactions ±24h around the post from Helius, in parallel.
4. `api/_lib/receipt.ts` does the math in code: pre-post buys, % of bag sold after, avg entry vs exit.
5. Results are cached at Vercel's edge (`Cache-Control`), and free lookups are rate-limited.

## Setup
- Vercel → Project → Settings → Environment Variables → add `HELIUS_API_KEY` (server-side only, no `VITE_` prefix).
- Local: `npm install`, then `vercel dev` (runs the app and the `api/` functions).

## Adding a KOL wallet
Only add a wallet if the KOL posted it themselves or it's clearly, publicly attributed. Always include `sourceUrl`.

## Next up
- Public KOL scorecard (needs a small database, e.g. Upstash Redis)
- Shareable image for the receipt card (OG image)
- Better follower-entry data
