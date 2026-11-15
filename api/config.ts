// Public app settings for the front end.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { paywallOn } from "./_lib/access.js";

export default function handler(_req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "public, s-maxage=60");
  return res.status(200).json({ paywall: paywallOn() });
}
