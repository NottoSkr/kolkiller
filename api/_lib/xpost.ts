// Read the KOL handle and post time straight from an X link. No X API needed.
// X post IDs are "snowflake" IDs: the top bits are milliseconds since 2010-11-04 (Twitter epoch).

const TWITTER_EPOCH_MS = 1288834974657n;

export interface ParsedPost {
  handle: string; // lowercase, no @
  postId: string;
  postTimeMs: number;
}

export function snowflakeToMs(id: string): number {
  return Number((BigInt(id) >> 22n) + TWITTER_EPOCH_MS);
}

export function parsePostLink(link: string): ParsedPost | null {
  const m = link
    .trim()
    .match(/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d{5,25})/i);
  if (!m) return null;
  const postId = m[2];
  const postTimeMs = snowflakeToMs(postId);
  // Sanity check: snowflake IDs started in late 2010; reject anything outside 2010..now+1day.
  if (postTimeMs < Date.UTC(2010, 10, 4) || postTimeMs > Date.now() + 86_400_000) return null;
  return { handle: m[1].toLowerCase(), postId, postTimeMs };
}
