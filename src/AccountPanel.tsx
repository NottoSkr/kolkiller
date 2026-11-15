import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useSession } from "./session";

function left(ms: number) {
  const d = Math.max(0, ms - Date.now());
  const days = Math.floor(d / 86_400_000);
  const hrs = Math.floor((d % 86_400_000) / 3_600_000);
  return days ? `${days}d ${hrs}h` : `${hrs}h`;
}

export default function AccountPanel() {
  const { connected } = useWallet();
  const { token, account, pricing, busy, error, signIn, signOut, startTrial, pay } = useSession();
  const price = pricing?.priceUsdc ?? 5;

  return (
    <section className="mt-6 rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <WalletMultiButton style={{ height: 40, fontSize: 14, background: "#27272a" }} />
        {token && (
          <button className="text-xs text-zinc-500 underline" onClick={signOut}>
            Sign out
          </button>
        )}
      </div>

      {!connected && <p className="mt-3 text-zinc-400">Connect a wallet to run new lookups. Viewing shared receipts is always free.</p>}

      {connected && !token && (
        <button disabled={!!busy} onClick={signIn} className="mt-3 w-full rounded-lg bg-zinc-100 py-2 font-semibold text-zinc-900 disabled:opacity-40">
          {busy || "Sign in (free message signature)"}
        </button>
      )}

      {token && account && (
        <div className="mt-3 space-y-2">
          {account.status === "paid" && (
            <p>
              ✅ <b>Pro</b>: {left(account.paidUntil!)} left · {account.lookupsToday}/{account.dailyLimit} lookups today
            </p>
          )}
          {account.status === "trial" && (
            <p>
              🆓 <b>Free trial</b>: {left(account.trialUntil!)} left · {account.lookupsToday}/{account.dailyLimit} lookups today
            </p>
          )}
          {account.status === "none" && <p className="text-zinc-400">No active plan on this wallet.</p>}

          {account.status === "none" && !account.trialUsed && (
            <button disabled={!!busy} onClick={startTrial} className="w-full rounded-lg bg-zinc-100 py-2 font-semibold text-zinc-900 disabled:opacity-40">
              {busy === "Checking wallet…" ? busy : `Start ${pricing?.trialDays ?? 3}-day free trial`}
            </button>
          )}
          <button disabled={!!busy} onClick={pay} className="w-full rounded-lg bg-red-600 py-2 font-bold disabled:opacity-40">
            {busy && busy !== "Checking wallet…" ? busy : account.status === "paid" ? `Add 30 days: ${price} USDC` : `Go Pro: ${price} USDC / 30 days`}
          </button>
          {pricing && account.status === "none" && !account.trialUsed && (
            <p className="text-xs text-zinc-500">
              Trial needs a wallet that's {pricing.trialRules.minAgeDays}+ days old, with {pricing.trialRules.minTxs}+ transactions and{" "}
              {pricing.trialRules.minSol}+ SOL. One trial per wallet.
            </p>
          )}
        </div>
      )}

      {error && <p className="mt-3 rounded-lg bg-red-950 p-2 text-red-300">{error}</p>}

      <details className="mt-3 text-xs text-zinc-500">
        <summary className="cursor-pointer">🔒 What we'll never ask you to sign</summary>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          <li>Sign-in is a message only. It sends nothing and approves nothing.</li>
          <li>The only transaction is the {price} USDC payment, shown in your wallet before you approve.</li>
          <li>We never ask for token approvals, delegations, or your seed phrase. If something asks, it isn't us.</li>
        </ul>
      </details>
    </section>
  );
}
