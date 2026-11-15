// Tiny Upstash Redis client over REST (no extra packages).
// Uses the KV_REST_API_URL / KV_REST_API_TOKEN that Vercel adds when the database is connected.
// Every key is prefixed "kk:" so KOL Killer data never mixes with other apps sharing the database.

export async function kv<T = unknown>(...cmd: (string | number)[]): Promise<T> {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error("Database not connected yet (KV_REST_API_URL / KV_REST_API_TOKEN missing).");
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd.map(String)),
  });
  const json = (await res.json()) as { result?: T; error?: string };
  if (json.error) throw new Error(`Database error: ${json.error}`);
  return json.result as T;
}

export const k = (...parts: string[]) => `kk:${parts.join(":")}`;
