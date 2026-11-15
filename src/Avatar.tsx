import { useState } from "react";

/** KOL profile picture (their current X picture); falls back to their initial. */
export function Avatar({ handle, name, size = 40 }: { handle: string; name?: string; size?: number }) {
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const failed = failedFor === handle;
  const letter = (name || handle || "?").replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase() || "?";
  const style = { width: size, height: size, fontSize: size * 0.45 };
  if (failed || !handle)
    return (
      <span style={style} className="inline-flex shrink-0 items-center justify-center rounded-full bg-zinc-800 font-bold text-zinc-300">
        {letter}
      </span>
    );
  return (
    <img
      key={handle}
      src={`/api/pfp?h=${encodeURIComponent(handle)}`}
      alt=""
      loading="lazy"
      style={style}
      className="shrink-0 rounded-full bg-zinc-800 object-cover"
      onError={() => setFailedFor(handle)}
    />
  );
}
