// Thin CoinGecko API client: one place for the key, caching and retries.
const cache = new Map();

export class CgError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function cg(path, { ttl = 60_000 } = {}) {
  const key = process.env.CG_API_KEY;
  if (!key) throw new CgError('Server is missing CG_API_KEY. Copy .env.example to .env and add your key.', 500);
  const base = process.env.CG_BASE || 'https://pro-api.coingecko.com/api/v3';
  const url = base + path;

  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttl) return hit.data;

  // Pro keys use x-cg-pro-api-key, demo keys use x-cg-demo-api-key.
  const header = base.includes('pro-api') ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key';
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { [header]: key, accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
    if (res.status === 429 && attempt < 2) {
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      continue;
    }
    if (res.status === 404) throw new CgError('Not found', 404);
    if (!res.ok) throw new CgError(`CoinGecko API returned ${res.status}`, res.status);
    const data = await res.json();
    cache.set(url, { at: Date.now(), data });
    return data;
  }
  throw new CgError('CoinGecko API is rate limiting us. Try again in a moment.', 429);
}
