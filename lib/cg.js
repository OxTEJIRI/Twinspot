// Thin Coingecko API client: one place for the key, caching and retries.
const cache = new Map();

export class CgError extends Error {
  constructor(message, status, fatal = false) {
    super(message);
    this.status = status;
    this.fatal = fatal; // a setup problem (no key, bad key): never hide it behind "no data"
  }
}

/** For .catch(): fall back to a default for ordinary misses, but let setup problems through. */
export const softFail = (fallback) => (e) => {
  if (e?.fatal) throw e;
  return fallback;
};

export async function cg(path, { ttl = 60_000 } = {}) {
  const key = (process.env.CG_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!key) throw new CgError('The server has no Coingecko API key (CG_API_KEY is not set).', 500, true);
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
    if (res.status === 401 || res.status === 403) {
      throw new CgError(`Coingecko rejected the API key (HTTP ${res.status}). Check CG_API_KEY and CG_BASE.`, 500, true);
    }
    if (!res.ok) throw new CgError(`Coingecko API returned ${res.status}`, res.status);
    const data = await res.json();
    cache.set(url, { at: Date.now(), data });
    return data;
  }
  throw new CgError('Coingecko API is rate limiting us. Try again in a moment.', 429);
}
