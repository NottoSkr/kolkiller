// Ethereum JSON-RPC through Alchemy. The key stays server-side (Vercel env var ALCHEMY_API_KEY).
export const ethConfigured = () => Boolean(process.env.ALCHEMY_API_KEY);

export async function ethRpc<T>(method: string, params: unknown[] = []): Promise<T> {
  const key = process.env.ALCHEMY_API_KEY;
  if (!key) throw new Error("ALCHEMY_API_KEY is not set");
  const r = await fetch(`https://eth-mainnet.g.alchemy.com/v2/${key}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const j = (await r.json()) as { result?: T; error?: { message: string } };
  if (!r.ok || j.error) throw new Error(j.error?.message ?? `Alchemy HTTP ${r.status}`);
  return j.result as T;
}
