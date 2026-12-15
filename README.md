# Twinspot

**Before you buy a Solana token, find out whether it's the real one or a copy.**

Anyone can launch a token called "dogwifhat" with dogwifhat's logo, website and X account, then wait for someone to buy the wrong one. Twinspot takes a token address (or just a name) and tells you in plain words which one is the original, which ones are copies, and why. It can also scan your wallet for tokens that copy well-known ones.

Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail) (Superteam Earn x Coingecko API), **Consumer Apps** track. All code in this repository was written during the hackathon, from 1 Dec 2026 onward. Nothing here existed before.

- **Live demo:** https://usetwinspot.vercel.app
- **Demo video (2:19):** https://x.com/0xTEJIRI/status/2132846678885478849 (also embedded in the app's "How it works" section)
- **Try it without setup:** open the app and press **a known copy**.

![Twinspot home: spot the fake before you buy](docs/home.jpg)

![A copy of dogwifhat: the verdict, a button to get the real one, and "Spot the difference"](docs/copy-verdict.jpg)

| On a phone: the verdict | On a phone: spot the difference |
|---|---|
| ![Phone verdict](docs/phone-verdict.jpg) | ![Phone comparison](docs/phone-difference.jpg) |

## What it does

- **Check a token.** Paste an address and get a verdict: a green "Looks like the real X", a red "Looks like a copy of X", or an amber "Not verified" for tokens it can't vouch for. A copy is shown side by side with the original, followed by the reasons in plain language.
- **Paste a link instead.** Links from pump.fun, Jupiter, Birdeye, Solscan, DexScreener and GeckoTerminal work. DexScreener and GeckoTerminal links point to a trading pool, so Twinspot looks the pool up on Coingecko (`GET /onchain/networks/solana/pools/{address}`) and checks the token traded in it.
- **Get the real one.** When a token is a copy, a button opens the *real* token on Jupiter, with a link to its Coingecko page. Twinspot only opens a link: it never trades for you.
- **Warn a friend.** Every result can be shared as a link or as a ready-made X post naming the copy and the real token's address.
- **Plain-English explainers.** A "?" next to every term (trading pools, mint authority, honeypot...) explains it in one sentence, and "How Twinspot decides" explains the method for newcomers.
- **Copy radar (live).** Every minute Twinspot scans the 200 newest Solana pools on Coingecko (`GET /onchain/networks/solana/new_pools?include=base_token`) and lists new, unlisted tokens whose name matches a well-known Solana coin's name or ticker (from `GET /coins/markets?category=solana-ecosystem` and `solana-meme-coins`). Click one to check it.
- **Verified originals, live.** A scrolling strip of well-known Solana tokens with live prices from `tokens/multi`. Click any to check it.
- **Spot the difference.** A copy is shown row by row against the real token: what a copy can fake (name, logo, website) is marked *same* or *borrowed*, and what it can't (address, money in pools, age, Coingecko listing) is compared side by side.
- **Type a name instead.** Searching "dogwifhat" ranks every Solana token that uses the name, marks the real one, and labels the rest.
- **Scan my wallet.** Connect Phantom or paste an address. Every token you hold is checked, and copies are listed first with the value at risk. This reads your public address only: nothing is signed and nothing is sent.
- **Every claim is traceable.** Each finding shows which Coingecko endpoint it came from. Where the data can't answer a question, it says "not verified" instead of guessing.

## How Coingecko API is used

Coingecko data is the whole product. Everything below goes through `lib/cg.js` (one client, with the key kept server-side) and `lib/engine.js`.

| What we need | Coingecko endpoint |
|---|---|
| Name, logo, price, liquidity, market cap, and whether Coingecko lists the token (`coingecko_coin_id`) for up to 30 tokens at once | `GET /onchain/networks/solana/tokens/multi/{addresses}` |
| Official website and X account, mint and freeze authority, honeypot flag, top-10 holder share | `GET /onchain/networks/solana/tokens/{address}/info` |
| Finding tokens that use the same name | `GET /onchain/search/pools?query=...&network=solana` |
| How old a token's first trading pool is | `GET /onchain/networks/solana/tokens/{address}/pools` |
| Which token a pasted DexScreener or GeckoTerminal pool link is about | `GET /onchain/networks/solana/pools/{address}` |
| Copy radar: the newest Solana pools and their tokens | `GET /onchain/networks/solana/new_pools?include=base_token` |
| Copy radar: well-known Solana coins to compare against | `GET /coins/markets?category=solana-ecosystem` (and `solana-meme-coins`) |

The logic, in short:

1. **Established = listed.** A token Coingecko lists as a coin is the established one. An unlisted token that shares its name is the suspect.
2. **Look-alikes** are found by searching pools for the token's name and ticker, then keeping tokens whose name matches after folding look-alike characters (`B0NK` = `bonk`) and allowing one typo, **or** whose logo matches. Logos are compared with a perceptual hash (`sharp`), so a re-saved copy of the same image still matches. A shared ticker alone is not treated as evidence, because tickers are not unique.
3. **Copies borrow the original's identity.** If an unlisted token uses the same website or X handle as the listed one, that is called out as a red flag.
4. **Risk signals** add context: pool age, liquidity, mint/freeze authority, honeypot flag, holder concentration.

**Attribution.** Following Coingecko's [attribution guide](https://brand.coingecko.com/resources/attribution-guide), every place the app shows Coingecko data carries a linked "Powered by Coingecko API" credit right under it, and on-chain data also credits GeckoTerminal: the live price strip, the Copy radar, every check result, name search and wallet scan, and the footer.

The decision rules live in `judge()` in [`lib/engine.js`](lib/engine.js) and are covered by `npm test`.

## How Solana is used

- **Solana onchain data** is the subject of every check: tokens are identified by their Solana mint address, and all market data is Coingecko's Solana network data.
- **Wallet connection.** "Connect Phantom" asks the user's Solana wallet for its public address and scans it. No signature and no transaction are requested.
- **Wallet scan reads the chain directly** with `getTokenAccountsByOwner` against Solana RPC (both the Token and Token-2022 programs), then checks each mint against Coingecko.

## Run it yourself

Requires Node 20.12 or newer.

```bash
git clone https://github.com/OxTEJIRI/Twinspot.git
cd Twinspot
npm install
cp .env.example .env     # then put your Coingecko API key in CG_API_KEY
npm start                # http://localhost:3000
npm test                 # unit tests for the decision logic
```

`.env.example` documents every setting. A Coingecko Pro/Analyst key uses the default `CG_BASE`. For a free Demo key, set `CG_BASE=https://api.coingecko.com/api/v3`. The key never reaches the browser: the front end calls `/api/check` and `/api/wallet`, and those call Coingecko.

Deploys to Vercel as-is (`public/` is served statically, `api/*.js` become functions). Set `CG_API_KEY` in the project's environment variables.

## Project layout

```
api/*.js                      serverless handlers: check, wallet, radar, originals (also mounted by dev-server.js locally)
lib/cg.js                     Coingecko client: key, caching, retries
lib/engine.js                 look-alike search, logo comparison, verdict rules, wallet scan
public/                       the app (plain HTML/CSS/JS, no build step)
test/engine.test.js           decision-logic tests
```

## Limits (what it does not do)

- It is a second opinion, not a guarantee and not financial advice. A token that isn't listed on Coingecko is "not verified", which does not mean fake.
- Look-alike discovery depends on Coingecko's pool search, so a copy with no trading pool can't be found.
- Tokens with very new or no logos can't be matched by logo, only by name.
- Wallet scans look at up to 90 tokens and run the deeper look-alike search on the 10 largest unlisted holdings.

Market data by [Coingecko API](https://www.coingecko.com/en/api).
