import { useState } from "react";

/** Coin image by mint address; falls back to the coin's first letter. */
export function CoinIcon({ mint, label, size = 28 }: { mint: string; label?: string; size?: number }) {
  // Try Jupiter's icon first, then the on-chain image, then the first letter.
  const [stage, setStage] = useState<{ mint: string; n: number }>({ mint, n: 0 });
  const n = stage.mint === mint ? stage.n : 0;
  const failed = n >= 2;
  const letter = (label || "?").replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase() || "?";
  const style = { width: size, height: size, fontSize: size * 0.45 };
  if (failed)
    return (
      <span style={style} className="inline-flex shrink-0 items-center justify-center rounded-full bg-zinc-800 font-bold text-zinc-300">
        {letter}
      </span>
    );
  return (
    <img
      key={`${mint}-${n}`}
      src={`/api/coinimg?mint=${mint}${n === 1 ? "&src=helius" : ""}`}
      alt=""
      loading="lazy"
      style={style}
      className="shrink-0 rounded-full bg-zinc-800 object-cover"
      onError={() => setStage({ mint, n: n + 1 })}
    />
  );
}
