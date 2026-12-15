// Twinspot engine: decides whether a Solana token is the real one or a copy,
// using only Coingecko API data (onchain token data, pools, search) plus a logo comparison.
import { cg, softFail } from './cg.js';

export const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const NET = '/onchain/networks/solana';

// ---------- text helpers ----------
const CONFUSABLE = { 0: 'o', 1: 'l', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };

/** Lowercase, strip accents, fold look-alike characters (0->o, 1->l...) and drop punctuation. */
export function norm(s) {
  return String(s || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/^\$/, '')
    .split('')
    .map((c) => CONFUSABLE[c] ?? c)
    .join('')
    .replace(/[^a-z]/g, '');
}

function withinOneEdit(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
}

/**
 * Do two tokens present themselves under the same (or near-identical) NAME?
 * A shared ticker alone is not evidence of copying (tickers are not unique), so ticker-to-ticker is ignored.
 */
export function sameName(a, b) {
  const an = norm(a.name);
  const bn = norm(b.name);
  const as = norm(a.symbol);
  const bs = norm(b.symbol);
  const pairs = [[an, bn], [an, bs], [as, bn]];
  return pairs.some(([x, y]) => x.length >= 3 && y.length >= 3 && (x === y || withinOneEdit(x, y)));
}

// ---------- logo comparison (perceptual hash) ----------
// sharp is loaded lazily: if the image library can't load on a host, logo matching is skipped
// and every other check still works.
let sharpLib;
async function loadSharp() {
  if (sharpLib === undefined) {
    try {
      sharpLib = (await import('sharp')).default;
    } catch (e) {
      console.warn('Logo matching disabled: sharp failed to load:', e.message);
      sharpLib = null;
    }
  }
  return sharpLib;
}

const hashCache = new Map();
async function dhash(url) {
  const sharp = await loadSharp();
  if (!sharp) return null;
  if (!url) return null;
  if (hashCache.has(url)) return hashCache.get(url);
  let bits = null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      const { data } = await sharp(buf)
        .flatten({ background: '#ffffff' })
        .grayscale()
        .resize(9, 8, { fit: 'fill' })
        .raw()
        .toBuffer({ resolveWithObject: true });
      bits = '';
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += data[y * 9 + x] > data[y * 9 + x + 1] ? '1' : '0';
    }
  } catch {
    bits = null;
  }
  hashCache.set(url, bits);
  return bits;
}
const hamming = (a, b) => {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
  return n;
};
const LOGO_MATCH_MAX_DISTANCE = 6; // of 64 bits

async function sameLogo(a, b) {
  const [ha, hb] = await Promise.all([dhash(a.image), dhash(b.image)]);
  if (!ha || !hb) return false;
  return hamming(ha, hb) <= LOGO_MATCH_MAX_DISTANCE;
}

// ---------- Coingecko data access ----------
const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

function shapeToken(item) {
  const a = item.attributes || {};
  return {
    address: a.address,
    name: a.name,
    symbol: a.symbol,
    image: a.image_url && !a.image_url.includes('missing') ? a.image_url : null,
    cgId: a.coingecko_coin_id || null,
    price: num(a.price_usd),
    liquidity: num(a.total_reserve_in_usd) ?? 0,
    volume24h: num(a.volume_usd?.h24),
    marketCap: num(a.market_cap_usd) ?? num(a.fdv_usd),
  };
}

/** Name + market data for up to many mints (Coingecko allows 30 per call). */
export async function tokensMulti(addresses) {
  const out = new Map();
  const list = [...new Set(addresses)];
  const chunks = [];
  for (let i = 0; i < list.length; i += 30) chunks.push(list.slice(i, i + 30));
  const results = await Promise.all(
    chunks.map((c) => cg(`${NET}/tokens/multi/${c.join(',')}`).catch(softFail({ data: [] }))),
  );
  for (const r of results) for (const item of r.data || []) out.set(item.attributes.address, shapeToken(item));
  return out;
}

async function tokenInfo(address) {
  try {
    const d = await cg(`${NET}/tokens/${address}/info`);
    const a = d.data?.attributes || {};
    return {
      websites: (a.websites || []).filter(Boolean),
      twitter: a.twitter_handle || null,
      telegram: a.telegram_handle || null,
      gtScore: num(a.gt_score),
      verified: a.gt_verified === true,
      holders: a.holders?.count ?? null,
      top10: num(a.holders?.distribution_percentage?.top_10),
      mintAuthority: a.mint_authority ?? 'unknown',
      freezeAuthority: a.freeze_authority ?? 'unknown',
      honeypot: a.is_honeypot ?? 'unknown',
      categories: a.categories || [],
    };
  } catch (e) {
    if (e.fatal) throw e;
    return null;
  }
}

/** Pools that mention a query, grouped by base token, with the combined liquidity and oldest pool. */
export async function searchTokens(query, pageCount = 2) {
  const pages = await Promise.all(
    Array.from({ length: pageCount }, (_, i) => i + 1).map((page) => cg(`/onchain/search/pools?query=${encodeURIComponent(query)}&network=solana&page=${page}`).catch(softFail({ data: [] }))),
  );
  const groups = new Map();
  for (const p of pages.flatMap((d) => d.data || [])) {
    const id = p.relationships?.base_token?.data?.id;
    if (!id) continue;
    const address = id.replace(/^solana_/, '');
    const a = p.attributes || {};
    const g = groups.get(address) || { address, liquidity: 0, oldest: null };
    g.liquidity += num(a.reserve_in_usd) || 0;
    if (a.pool_created_at && (!g.oldest || a.pool_created_at < g.oldest)) g.oldest = a.pool_created_at;
    groups.set(address, g);
  }
  return [...groups.values()];
}

async function oldestPool(address) {
  try {
    const d = await cg(`${NET}/tokens/${address}/pools?page=1`);
    let oldest = null;
    for (const p of d.data || []) {
      const t = p.attributes?.pool_created_at;
      if (t && (!oldest || t < oldest)) oldest = t;
    }
    return oldest;
  } catch (e) {
    if (e.fatal) throw e;
    return null;
  }
}

const daysSince = (iso) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 86_400_000) : null);
const money = (n) =>
  n == null ? 'unknown' : n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`;

// ---------- finding look-alikes ----------
/**
 * Other Solana tokens that use the same (or near-identical) name/ticker, or that reuse the same logo.
 * Each comes back with the reasons it was flagged and where the evidence came from.
 */
async function findLookalikes(token, { checkLogos = true, quick = false } = {}) {
  const names = quick ? [token.name] : [token.name, token.symbol];
  const queries = [...new Set(names.filter((q) => q && norm(q).length >= 2))];
  const found = new Map();
  for (const r of (await Promise.all(queries.map((q) => searchTokens(q, 1)))).flat()) {
    if (r.address === token.address) continue;
    const prev = found.get(r.address);
    found.set(r.address, prev ? { ...prev, liquidity: Math.max(prev.liquidity, r.liquidity) } : r);
  }
  const top = [...found.values()].sort((a, b) => b.liquidity - a.liquidity).slice(0, 14);
  if (!top.length) return [];
  const meta = await tokensMulti(top.map((t) => t.address));

  const candidates = top.map((t) => ({ ...meta.get(t.address), oldest: t.oldest })).filter((c) => c.address);
  const flagged = await Promise.all(
    candidates.map(async (c, i) => {
      const reasons = [];
      if (sameName(token, c)) reasons.push('name');
      if (checkLogos && (reasons.length || i < 6) && c.image && token.image && (await sameLogo(token, c))) reasons.push('logo');
      return reasons.length ? { ...c, reasons } : null;
    }),
  );
  return flagged.filter(Boolean).sort((a, b) => Number(!!b.cgId) - Number(!!a.cgId) || b.liquidity - a.liquidity);
}

// ---------- verdict ----------
const SRC = {
  token: `GET ${NET}/tokens/{address}`,
  info: `GET ${NET}/tokens/{address}/info`,
  search: 'GET /onchain/search/pools?query={name}',
  multi: `GET ${NET}/tokens/multi/{addresses}`,
  pools: `GET ${NET}/tokens/{address}/pools`,
};

function signal(level, text, src) {
  return { level, text, src };
}

/**
 * Turn the evidence into a plain-language verdict.
 *  real    - listed on Coingecko, so it is the established token
 *  copy    - an established token with the same name/logo exists and this one is not it
 *  caution - cannot be verified (new, thin, unlisted) - not necessarily fake
 */
export function judge(token, info, oldest, lookalikes, realInfo = null) {
  const signals = [];
  const age = daysSince(oldest);
  const bigger = lookalikes.find((l) => l.cgId) || lookalikes.find((l) => l.liquidity >= Math.max(50_000, token.liquidity * 10));
  const listedCopyOf = !token.cgId ? lookalikes.find((l) => l.cgId) : null;

  signals.push(
    token.cgId
      ? signal('good', `Listed on Coingecko (id: ${token.cgId}).`, SRC.token)
      : signal('warn', 'Not listed on Coingecko, so there is no established record for this token.', SRC.token),
  );

  if (lookalikes.length) {
    const top = lookalikes[0];
    signals.push(
      signal(
        token.cgId ? 'info' : 'bad',
        token.cgId
          ? `${lookalikes.length} other token${lookalikes.length > 1 ? 's' : ''} ${lookalikes.length > 1 ? 'copy' : 'copies'} its name or logo (most liquid: "${top.name}" with ${money(top.liquidity)} in pools).`
          : `${lookalikes.length} other token${lookalikes.length > 1 ? 's' : ''} ${lookalikes.length > 1 ? 'use' : 'uses'} the same ${top.reasons.join(' and ')}. "${top.name}" ${top.cgId ? 'is listed on Coingecko' : `has ${money(top.liquidity)} in pools`}.`,
        SRC.search,
      ),
    );
  } else {
    signals.push(signal('good', 'No other token with the same name or logo was found.', SRC.search));
  }

  if (age != null) {
    signals.push(
      age < 7
        ? signal('bad', `Brand new: first trading pool is only ${age} day${age === 1 ? '' : 's'} old.`, SRC.pools)
        : age < 30
          ? signal('warn', `Young: first trading pool is ${age} days old.`, SRC.pools)
          : signal('good', `Trading for ${age >= 365 ? `${(age / 365).toFixed(1)} years` : `${age} days`}.`, SRC.pools),
    );
  }

  signals.push(
    token.liquidity < 10_000
      ? signal('bad', `Only ${money(token.liquidity)} in trading pools, so you may not be able to sell.`, SRC.token)
      : token.liquidity < 100_000
        ? signal('warn', `${money(token.liquidity)} in trading pools. Thin: large sales will move the price.`, SRC.token)
        : signal('good', `${money(token.liquidity)} in trading pools.`, SRC.token),
  );

  if (info) {
    const hasLinks = info.websites.length || info.twitter;
    const host = (u) => String(u).toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
    const borrowed =
      realInfo &&
      ((info.twitter && info.twitter.toLowerCase() === (realInfo.twitter || '').toLowerCase()) ||
        info.websites.some((w) => realInfo.websites.some((r) => host(r) === host(w))));
    if (borrowed) {
      signals.push(signal('bad', `Uses the same website or X account as the listed token (${[realInfo.websites[0] && host(realInfo.websites[0]), realInfo.twitter && '@' + realInfo.twitter].filter(Boolean).join(', ')}). Copies often borrow the real project's links.`, SRC.info));
    } else signals.push(
      hasLinks
        ? signal('good', `Official links on file: ${[info.websites[0] && info.websites[0].replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), info.twitter && '@' + info.twitter].filter(Boolean).join(', ')}.`, SRC.info)
        : signal('warn', 'No website or X account on file.', SRC.info),
    );
    if (info.mintAuthority === 'yes') signals.push(signal('bad', 'The creator can still mint unlimited new tokens.', SRC.info));
    if (info.freezeAuthority === 'yes') signals.push(signal('warn', 'The creator can freeze holders\' tokens.', SRC.info));
    if (info.honeypot === 'yes') signals.push(signal('bad', 'Flagged as a honeypot: buyers may be unable to sell.', SRC.info));
    if (info.top10 != null && info.top10 > 50) signals.push(signal('warn', `The top 10 wallets hold ${info.top10.toFixed(0)}% of the supply.`, SRC.info));
  }

  const severe = signals.some((s) => s.level === 'bad');
  let verdict;
  let headline;
  let summary;
  let real = null;

  if (listedCopyOf || (!token.cgId && bigger && lookalikes.some((l) => l === bigger))) {
    real = listedCopyOf || bigger;
    const sure = !!listedCopyOf;
    verdict = 'copy';
    headline = sure ? `Looks like a copy of ${real.name}` : `Possibly a copy of ${real.name}`;
    summary = sure
      ? `A token with the same ${real.reasons.join(' and ')} is listed on Coingecko. This one is a different token and is not listed. Check the address before you buy.`
      : `A much bigger token uses the same ${real.reasons.join(' and ')}. This one is not listed on Coingecko. Treat it as a copy until proven otherwise.`;
  } else if (token.cgId) {
    verdict = 'real';
    headline = `Looks like the real ${token.name}`;
    summary = severe
      ? 'It is an established, listed token, but some details below deserve a look.'
      : 'It is an established token listed on Coingecko, and we found no sign it is impersonating another token.';
    if (lookalikes.length) summary += ` Note that ${lookalikes.length} copycat${lookalikes.length > 1 ? 's' : ''} of it exist${lookalikes.length > 1 ? '' : 's'}, so always check the address.`;
  } else {
    verdict = 'caution';
    headline = 'Not verified';
    summary = severe
      ? 'We could not match it to a known token, and the details below are warning signs.'
      : 'We found no copies of it, but it is not listed on Coingecko, so there is nothing to confirm it against. New does not mean fake, but be careful.';
  }
  return { verdict, headline, summary, signals, real };
}

// ---------- public API ----------
const profile = (t, extra = {}) => ({
  address: t.address,
  name: t.name,
  symbol: t.symbol,
  image: t.image,
  cgId: t.cgId,
  price: t.price,
  liquidity: t.liquidity,
  volume24h: t.volume24h,
  marketCap: t.marketCap,
  ...extra,
});

export async function checkAddress(address) {
  const [metaMap, info, oldest] = await Promise.all([tokensMulti([address]), tokenInfo(address), oldestPool(address)]);
  const token = metaMap.get(address);
  if (!token) {
    return {
      kind: 'address',
      address,
      verdict: 'caution',
      headline: 'No market data for this address',
      summary: 'Coingecko has no trading pools for this address. It may not be a token, may have never traded, or may be brand new. There is nothing to verify it against.',
      signals: [signal('warn', 'No trading pools found.', SRC.token)],
      token: { address },
      lookalikes: [],
      real: null,
    };
  }
  const lookalikes = await findLookalikes(token);
  const listed = !token.cgId ? lookalikes.find((l) => l.cgId) : null;
  const realInfo = listed ? await tokenInfo(listed.address) : null;
  const result = judge(token, info, oldest, lookalikes, realInfo);
  return {
    kind: 'address',
    address,
    verdict: result.verdict,
    headline: result.headline,
    summary: result.summary,
    signals: result.signals,
    token: profile(token, { age: daysSince(oldest), info }),
    real: result.real && profile(result.real, { reasons: result.real.reasons, age: daysSince(result.real.oldest), info: result.real.address === listed?.address ? realInfo : null }),
    lookalikes: lookalikes.map((l) => profile(l, { reasons: l.reasons, age: daysSince(l.oldest) })),
  };
}

/** "Which one is the real WIF?" - rank every token that goes by this name. */
export async function checkName(query) {
  const q = norm(query);
  const found = (await searchTokens(query)).sort((a, b) => b.liquidity - a.liquidity).slice(0, 16);
  if (!found.length) return { kind: 'name', query, results: [], message: 'No Solana tokens found with that name.' };
  const meta = await tokensMulti(found.map((f) => f.address));
  let tokens = found.map((f) => ({ ...meta.get(f.address), oldest: f.oldest })).filter((t) => t.address);
  const exact = tokens.filter((t) => [norm(t.name), norm(t.symbol)].some((n) => n === q || withinOneEdit(n, q)));
  tokens = (exact.length ? exact : tokens.slice(0, 5)).sort((a, b) => Number(!!b.cgId) - Number(!!a.cgId) || b.liquidity - a.liquidity).slice(0, 8);

  const anchor = tokens[0];
  const results = await Promise.all(
    tokens.map(async (t, i) => {
      const logoMatch = i > 0 && anchor.image && t.image ? await sameLogo(anchor, t) : false;
      let verdict;
      let headline;
      if (i === 0 && t.cgId) {
        verdict = 'real';
        headline = 'The real one';
      } else if (anchor.cgId && !t.cgId) {
        verdict = 'copy';
        headline = logoMatch ? 'Copy: same name and logo' : 'Not the original: not listed on Coingecko';
      } else if (t.cgId) {
        verdict = 'real';
        headline = 'Also listed on Coingecko';
      } else {
        verdict = 'caution';
        headline = 'Not verified';
      }
      return { ...profile(t, { age: daysSince(t.oldest) }), verdict, headline, logoMatch };
    }),
  );
  return { kind: 'name', query, results, realFound: !!anchor.cgId };
}

// ---------- links: pump.fun, DexScreener, Jupiter, Birdeye, Solscan, GeckoTerminal... ----------
const QUOTES = new Set([
  'So11111111111111111111111111111111111111112', // wrapped SOL
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
]);

/** Pull candidate Solana addresses out of whatever the user pasted (a bare address or any link). */
export function addressesIn(text) {
  const parts = String(text).split(/[^1-9A-HJ-NP-Za-km-z]+/).filter((p) => B58.test(p));
  const unique = [...new Set(parts)];
  const nonQuote = unique.filter((a) => !QUOTES.has(a));
  return nonQuote.length ? nonQuote : unique;
}

/**
 * Turn a pasted link into a token mint. Most sites put the mint in the URL, but DexScreener and
 * GeckoTerminal use the trading pool's address, so those are looked up as pools.
 */
export async function resolveToken(text) {
  const candidates = addressesIn(text);
  if (!candidates.length) return null;
  const known = await tokensMulti(candidates);
  const direct = candidates.find((a) => known.has(a));
  if (direct) return { address: direct, via: candidates.length > 1 || text.trim() !== direct ? 'link' : 'address' };
  for (const a of candidates) {
    try {
      const d = await cg(`${NET}/pools/${a}`);
      const rel = d.data?.relationships || {};
      const base = rel.base_token?.data?.id?.replace(/^solana_/, '');
      const quote = rel.quote_token?.data?.id?.replace(/^solana_/, '');
      const mint = base && !QUOTES.has(base) ? base : quote;
      if (mint) return { address: mint, via: 'pool', pool: a };
    } catch (e) {
      if (e.fatal) throw e; /* otherwise: not a pool either */
    }
  }
  return { address: candidates[0], via: 'address' };
}

export async function check(input) {
  const q = String(input || '').trim();
  if (!q) throw Object.assign(new Error('Type a token name or paste its address.'), { status: 400 });
  const looksLikeLink = /[/.:?=]/.test(q) || B58.test(q);
  if (looksLikeLink) {
    const found = await resolveToken(q);
    if (found) {
      const result = await checkAddress(found.address);
      return { ...result, input: q, resolvedVia: found.via };
    }
    if (/^https?:\/\//i.test(q)) throw Object.assign(new Error('That link has no Solana token address in it. Paste the token\'s address or its name instead.'), { status: 400 });
  }
  return checkName(q);
}

// ---------- wallet scan ----------
const TOKEN_PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];

async function rpc(method, params) {
  const url = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(20_000),
  });
  const j = await res.json();
  if (j.error) throw new Error(j.error.message);
  return j.result;
}

export async function holdings(owner) {
  let failures = 0;
  const lists = await Promise.all(
    TOKEN_PROGRAMS.map((programId) =>
      rpc('getTokenAccountsByOwner', [owner, { programId }, { encoding: 'jsonParsed' }])
        .catch(() => rpc('getTokenAccountsByOwner', [owner, { programId }, { encoding: 'jsonParsed' }])) // one retry
        .catch(() => {
          failures++;
          return { value: [] };
        }),
    ),
  );
  if (failures === TOKEN_PROGRAMS.length) throw Object.assign(new Error("Couldn't read this wallet from Solana right now. Please try again in a moment."), { status: 503 });
  const byMint = new Map();
  for (const l of lists) {
    for (const acc of l.value || []) {
      const i = acc.account.data.parsed.info;
      const amount = i.tokenAmount.uiAmount || 0;
      if (amount > 0) byMint.set(i.mint, (byMint.get(i.mint) || 0) + amount);
    }
  }
  return byMint;
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

export async function scanWallet(owner) {
  owner = addressesIn(owner)[0] || owner; // accept a Solscan / explorer link too
  if (!B58.test(owner)) throw Object.assign(new Error('That does not look like a Solana wallet address.'), { status: 400 });
  const held = await holdings(owner);
  if (!held.size) return { kind: 'wallet', owner, total: 0, tokens: [], summary: { copies: 0, listed: 0, unverified: 0, copyValue: 0 }, message: 'No tokens found in this wallet.' };

  const mints = [...held.keys()].slice(0, 90);
  const meta = await tokensMulti(mints);
  const rows = mints.map((mint) => {
    const t = meta.get(mint);
    const amount = held.get(mint);
    return t ? { ...t, amount, value: t.price != null ? t.price * amount : null } : { address: mint, name: null, symbol: null, image: null, cgId: null, liquidity: 0, amount, value: null, noMarket: true };
  });
  // Look hardest at the unlisted tokens that have names, biggest holdings first.
  const suspects = rows
    .filter((r) => !r.cgId && r.name)
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1))
    .slice(0, 10);
  const lookalikeMap = new Map();
  await pool(suspects, 8, async (r) => {
    lookalikeMap.set(r.address, await findLookalikes(r, { checkLogos: false, quick: true }));
  });

  const tokens = rows.map((r) => {
    if (r.cgId) return { ...profile(r, { amount: r.amount, value: r.value }), verdict: 'real', note: 'Listed on Coingecko' };
    if (r.noMarket) return { ...profile(r, { amount: r.amount, value: null }), verdict: 'caution', note: 'No trading data. Often unsolicited airdrop spam.' };
    const l = lookalikeMap.get(r.address) || [];
    const real = l.find((x) => x.cgId);
    if (real) return { ...profile(r, { amount: r.amount, value: r.value }), verdict: 'copy', note: `Looks like a copy of ${real.name}`, real: profile(real) };
    return { ...profile(r, { amount: r.amount, value: r.value }), verdict: 'caution', note: l.length ? `${l.length} look-alike${l.length > 1 ? 's' : ''} found, none listed` : 'Not listed on Coingecko' };
  });
  const rank = { copy: 0, caution: 1, real: 2 };
  tokens.sort((a, b) => rank[a.verdict] - rank[b.verdict] || (b.value ?? -1) - (a.value ?? -1));
  const summary = {
    copies: tokens.filter((t) => t.verdict === 'copy').length,
    listed: tokens.filter((t) => t.verdict === 'real').length,
    unverified: tokens.filter((t) => t.verdict === 'caution').length,
    copyValue: tokens.filter((t) => t.verdict === 'copy').reduce((s, t) => s + (t.value || 0), 0),
  };
  return { kind: 'wallet', owner, total: held.size, shown: tokens.length, tokens, summary };
}

// ---------- copy radar: new Solana tokens named like a well-known one ----------
const ORIGINALS = [
  'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', // dogwifhat
  'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', // Bonk
  'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', // Jupiter
  '6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN', // OFFICIAL TRUMP
  'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3', // Pyth
  '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R', // Raydium
  'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL', // Jito
  '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr', // Popcat
];
let originalsCache = null;

/** Live prices for a handful of well-known Solana originals (for the scrolling strip). */
export async function originals() {
  if (originalsCache && Date.now() - originalsCache.at < 60_000) return originalsCache.data;
  const meta = await tokensMulti(ORIGINALS);
  const data = ORIGINALS.map((a) => meta.get(a)).filter(Boolean).map((t) => profile(t));
  if (data.length) originalsCache = { at: Date.now(), data }; // never keep an empty answer
  return data;
}

let famousCache = null;
async function famousNames() {
  if (famousCache && Date.now() - famousCache.at < 6 * 3600_000) return famousCache.map;
  const lists = await Promise.all(
    ['solana-ecosystem', 'solana-meme-coins'].map((cat) => cg(`/coins/markets?vs_currency=usd&category=${cat}&per_page=250&page=1`, { ttl: 6 * 3600_000 }).catch(softFail([]))),
  );
  const byName = new Map();
  const bySymbol = new Map();
  for (const c of lists.flat()) {
    const n = norm(c.name);
    const s = norm(c.symbol);
    const entry = { id: c.id, name: c.name, symbol: c.symbol?.toUpperCase(), image: c.image };
    if (n.length >= 4 && !byName.has(n)) byName.set(n, entry);
    if (s.length >= 4 && !bySymbol.has(s)) bySymbol.set(s, entry);
  }
  famousCache = { at: Date.now(), map: { byName, bySymbol } };
  return famousCache.map;
}

let radarCache = null;

/**
 * Scan Coingecko's newest Solana pools for unlisted tokens whose NAME matches a well-known
 * Solana coin's name or ticker (name-to-name, name-to-ticker, ticker-to-name; never ticker-to-ticker).
 */
export async function radar() {
  if (radarCache && Date.now() - radarCache.at < 90_000) return radarCache.data;
  const [{ byName, bySymbol }, pages] = await Promise.all([
    famousNames(),
    Promise.all(Array.from({ length: 10 }, (_, i) => cg(`${NET}/new_pools?include=base_token&page=${i + 1}`, { ttl: 60_000 }).catch(softFail({ data: [], included: [] })))),
  ]);
  const tokens = new Map();
  for (const p of pages) for (const t of p.included || []) tokens.set(t.id, t.attributes);
  const pools = new Map();
  for (const p of pages) {
    for (const pool of p.data || []) {
      const id = pool.relationships?.base_token?.data?.id;
      if (!id || pools.has(id)) continue;
      pools.set(id, { liquidity: num(pool.attributes?.reserve_in_usd) ?? 0, created: pool.attributes?.pool_created_at, pool: pool.attributes?.address });
    }
  }
  const seen = new Set();
  const items = [];
  for (const [id, a] of tokens) {
    if (!a || a.coingecko_coin_id || QUOTES.has(a.address) || seen.has(a.address)) continue;
    const n = norm(a.name);
    const s = norm(a.symbol);
    // A ticker alone matching a coin's name is weak evidence, so it needs a longer word.
    const match = (n.length >= 4 && (byName.get(n) || bySymbol.get(n))) || (s.length >= 5 && byName.get(s));
    if (!match) continue;
    seen.add(a.address);
    const pool = pools.get(id) || {};
    items.push({
      address: a.address,
      name: a.name,
      symbol: a.symbol,
      image: a.image_url && !a.image_url.includes('missing') ? a.image_url : null,
      liquidity: pool.liquidity ?? 0,
      created: pool.created || null,
      copies: match,
    });
  }
  items.sort((x, y) => String(y.created).localeCompare(String(x.created)));
  // Several fresh tokens with the same name: show the newest once, with how many there are.
  const grouped = new Map();
  for (const it of items) {
    const key = `${norm(it.name)}|${it.copies.id}`;
    const g = grouped.get(key);
    if (g) g.count += 1;
    else grouped.set(key, { ...it, count: 1 });
  }
  const list = [...grouped.values()];
  const scannedPools = pages.reduce((n, p) => n + (p.data?.length || 0), 0);
  const data = { scannedPools, found: items.length, items: list.slice(0, 12), at: new Date().toISOString() };
  if (scannedPools) radarCache = { at: Date.now(), data };
  return data;
}
