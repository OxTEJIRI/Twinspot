// Unit tests for the decision logic (no network needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { norm, sameName, judge, addressesIn } from '../lib/engine.js';

const tok = (o) => ({ address: 'A'.repeat(44), name: 'Token', symbol: 'TKN', image: null, cgId: null, price: 1, liquidity: 500_000, volume24h: 1, marketCap: 1, ...o });
const info = (o = {}) => ({ websites: ['https://real.xyz'], twitter: 'real', gtScore: 50, verified: false, holders: 100, top10: 20, mintAuthority: 'no', freezeAuthority: 'no', honeypot: 'no', categories: [], ...o });
const days = (n) => new Date(Date.now() - n * 86_400_000).toISOString();

test('norm folds look-alike characters and punctuation', () => {
  assert.equal(norm('$B0NK'), 'bonk');
  assert.equal(norm('Dog-Wif Hat!'), 'dogwifhati'); // "!" folds to "i", same as in a fake "hat!"
  assert.equal(norm('Ünïcode'), 'unicode');
});

test('sameName catches near-identical names but ignores a shared ticker alone', () => {
  assert.equal(sameName(tok({ name: 'Bonk', symbol: 'BONK' }), tok({ name: 'B0nk', symbol: 'X' })), true);
  assert.equal(sameName(tok({ name: 'dogwifhat', symbol: 'WIF' }), tok({ name: 'wif hat', symbol: 'WIF' })), false);
  assert.equal(sameName(tok({ name: 'a meme cat', symbol: 'AMC' }), tok({ name: 'AMC Entertainment', symbol: 'AMC' })), false);
});

test('a listed token with no better candidate is judged real', () => {
  const r = judge(tok({ cgId: 'bonk' }), info(), days(900), []);
  assert.equal(r.verdict, 'real');
});

test('an unlisted token that shares a name with a listed one is a copy', () => {
  const real = tok({ name: 'Bonk', cgId: 'bonk', liquidity: 1e6, reasons: ['name'], oldest: days(900) });
  const r = judge(tok({ name: 'Bonk', liquidity: 21 }), info(), days(20), [{ ...real }]);
  assert.equal(r.verdict, 'copy');
  assert.equal(r.real.cgId, 'bonk');
});

test('a copy that borrows the real token\'s links is called out', () => {
  const real = tok({ name: 'Bonk', cgId: 'bonk', reasons: ['name'] });
  const r = judge(tok({ name: 'Bonk', liquidity: 50 }), info({ twitter: 'bonk_inu' }), days(10), [real], info({ twitter: 'bonk_inu' }));
  assert.ok(r.signals.some((s) => s.level === 'bad' && /same website or X account/.test(s.text)));
});

test('an unlisted token with no look-alikes is "not verified", never "real"', () => {
  const r = judge(tok({ liquidity: 4_000 }), info(), days(2), []);
  assert.equal(r.verdict, 'caution');
  assert.ok(r.signals.some((s) => s.level === 'bad'));
});

test('a much bigger unlisted look-alike makes a small token a likely copy', () => {
  const big = tok({ name: 'Foo', liquidity: 900_000, reasons: ['name'] });
  const r = judge(tok({ name: 'Foo', liquidity: 2_000 }), info(), days(5), [big]);
  assert.equal(r.verdict, 'copy');
  assert.match(r.headline, /Possibly/);
});

test('addressesIn pulls the token out of common links and skips SOL/USDC', () => {
  const wif = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm';
  assert.deepEqual(addressesIn(`https://jup.ag/swap/SOL-${wif}`), [wif]);
  assert.deepEqual(addressesIn(`https://birdeye.so/token/${wif}?chain=solana`), [wif]);
  assert.deepEqual(addressesIn(`https://jup.ag/swap?sell=So11111111111111111111111111111111111111112&buy=${wif}`), [wif]);
  assert.deepEqual(addressesIn('https://example.com/hello'), []);
});
