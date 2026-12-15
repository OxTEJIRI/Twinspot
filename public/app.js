// Twinspot front end: plain JavaScript, no build step.
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const money = (n) => {
  if (n == null) return 'n/a';
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K`;
  if (n >= 1) return `$${n.toFixed(n >= 100 ? 0 : 2)}`;
  return n > 0 ? `$${n.toFixed(4)}` : '$0';
};
const ageText = (d) => (d == null ? 'unknown' : d < 1 ? 'today' : d < 60 ? `${d} days` : d < 730 ? `${Math.round(d / 30)} months` : `${(d / 365).toFixed(1)} years`);
const short = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '');
const ICON = { real: '✓', copy: '!', caution: '?' };

function logo(t) {
  const letter = esc((t.symbol || t.name || '?').replace(/^\$/, '').slice(0, 1).toUpperCase());
  return t.image
    ? `<img class="logo" src="${esc(t.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML='<span class=&quot;logo&quot;>${letter}</span>'">`
    : `<span class="logo">${letter}</span>`;
}

const loading = (msg) => `<div class="loading"><div class="spin"></div><span>${esc(msg)}</span></div>`;
const errBox = (msg) => `<div class="err"><b>Something went wrong.</b> ${esc(msg)}</div>`;

async function api(path) {
  const res = await fetch(path);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

// ---------- tabs ----------
for (const tab of document.querySelectorAll('.tab')) {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => {
      t.classList.toggle('on', t === tab);
      t.setAttribute('aria-selected', t === tab);
    });
    $('#check').hidden = tab.dataset.tab !== 'check';
    $('#wallet').hidden = tab.dataset.tab !== 'wallet';
  });
}

// ---------- plain-English explainers ----------
const TIPS = {
  pools: 'Trading pools hold the money people trade against. If a pool is small, selling even a little can crash the price, or you may not be able to sell at all.',
  listed: 'CoinGecko lists a token as a coin only after reviewing it. A listed token is the established one. Copies are almost never listed.',
  age: 'How long ago the token\'s first trading pool appeared. Copies are usually days or weeks old. The real token has often been around for years.',
  mint: 'Mint authority means the creator can still create new tokens whenever they like, which can water down everyone else\'s share.',
  freeze: 'Freeze authority means the creator can lock your tokens so you can\'t move or sell them.',
  honeypot: 'A honeypot lets you buy but stops you from selling. Your money goes in and can\'t come out.',
  holders: 'If a few wallets own most of the supply, they can sell all at once and crash the price.',
  links: 'Copies often list the real project\'s website and X account so they look legitimate. Same links but a different token address is a red flag.',
  lookalike: 'A look-alike is a different token using the same name or logo. Only the token address is unique: always compare it.',
  address: 'Every token has a unique address. Names and logos can be copied, but the address can\'t. This is what you check before buying.',
};
const tip = (key) => `<button class="tip" type="button" aria-label="What does this mean?" data-tip="${esc(TIPS[key])}">?</button>`;
const SIGNAL_TIPS = [
  [/website or X account/i, 'links'],
  [/Official links/i, 'links'],
  [/mint unlimited/i, 'mint'],
  [/freeze/i, 'freeze'],
  [/honeypot/i, 'honeypot'],
  [/top 10 wallets/i, 'holders'],
  [/trading pools/i, 'pools'],
  [/listed on CoinGecko|Not listed/i, 'listed'],
  [/same name|logo/i, 'lookalike'],
  [/old|Trading for|Brand new/i, 'age'],
];
const signalTip = (text) => {
  const hit = SIGNAL_TIPS.find(([re]) => re.test(text));
  return hit ? tip(hit[1]) : '';
};

// ---------- "get the real one" and "warn a friend" ----------
const jupiter = (mint) => `https://jup.ag/swap/SOL-${encodeURIComponent(mint)}`;
const geckoPage = (id) => `https://www.coingecko.com/en/coins/${encodeURIComponent(id)}`;
const resultLink = (address) => `${location.origin}/?q=${encodeURIComponent(address)}`;

function realActions(real) {
  if (!real?.address) return '';
  return `<div class="actions">
    <a class="btn good" href="${jupiter(real.address)}" target="_blank" rel="noopener">Get the real ${esc(real.symbol || real.name)} on Jupiter ↗</a>
    ${real.cgId ? `<a class="btn" href="${geckoPage(real.cgId)}" target="_blank" rel="noopener">See it on CoinGecko ↗</a>` : ''}
    <p class="fine">Opens Jupiter with the real token's address filled in. Twinspot never trades for you. Check that the address on Jupiter ends in <b>${esc(real.address.slice(-4))}</b>.</p>
  </div>`;
}

function shareText(r) {
  const t = r.token;
  const name = t.name || 'this token';
  if (r.verdict === 'copy' && r.real) return `Heads up: this "${name}" (${short(t.address)}) looks like a copy. The real ${r.real.name} is ${r.real.address}. Checked with Twinspot:`;
  if (r.verdict === 'real') return `${name} (${short(t.address)}) checks out as the real one. Checked with Twinspot:`;
  return `Couldn't verify "${name}" (${short(t.address)}). Be careful before buying. Checked with Twinspot:`;
}

function shareBar(r) {
  const link = resultLink(r.token.address);
  const x = `https://x.com/intent/post?text=${encodeURIComponent(shareText(r))}&url=${encodeURIComponent(link)}`;
  return `<div class="share"><span>${r.verdict === 'copy' ? 'Warn a friend' : 'Share this check'}</span>
    <a class="btn" href="${x}" target="_blank" rel="noopener">Post on X ↗</a>
    <button class="btn" data-copy="${esc(link)}" data-label="Copy link">Copy link</button></div>`;
}

// ---------- check a token ----------
function tokenCard(title, t, extra = '') {
  return `<div class="card"><h3>${esc(title)}</h3>
    <div class="tok">${logo(t)}<div><b>${esc(t.name || 'Unknown')}</b><small>${esc(t.symbol || '')}</small></div></div>
    <ul class="facts">
      <li><span>In trading pools ${tip('pools')}</span><span>${money(t.liquidity)}</span></li>
      <li><span>Trading for ${tip('age')}</span><span>${ageText(t.age)}</span></li>
      <li><span>On CoinGecko ${tip('listed')}</span><span>${t.cgId ? 'Yes' : 'No'}</span></li>
      ${extra}
    </ul>
    <div class="addr">${esc(t.address)} <button data-copy="${esc(t.address)}" data-label="copy">copy</button> ${tip('address')}</div></div>`;
}

function renderAddress(r) {
  const t = r.token;
  const cards = r.real
    ? `<div class="compare">${tokenCard('This token', t)}${tokenCard('The real one', r.real)}</div>`
    : t.name
      ? `<div class="compare one">${tokenCard(r.verdict === 'real' ? 'The token' : 'This token', t)}</div>`
      : '';
  const signals = r.signals
    .map((s) => `<div class="sig"><span class="dot ${s.level}"></span><div>${esc(s.text)} ${signalTip(s.text)}<small>source: ${esc(s.src)}</small></div></div>`)
    .join('');
  const others = (r.lookalikes || []).filter((l) => !r.real || l.address !== r.real.address);
  const list = others.length
    ? `<details class="more"><summary>${others.length} other look-alike${others.length > 1 ? 's' : ''}</summary><div class="rank">${others
        .map(
          (l) => `<div class="item ${l.cgId ? 'real' : 'caution'}">${logo(l)}<div class="mid"><b>${esc(l.name)}</b> <small>${esc(l.symbol)}</small>
          <div class="meta">${money(l.liquidity)} in pools · ${ageText(l.age)} · same ${esc((l.reasons || []).join(' and '))} · ${l.cgId ? 'listed on CoinGecko' : 'not listed'}</div></div>
          <button class="go" data-check="${esc(l.address)}">Check</button></div>`,
        )
        .join('')}</div></details>`
    : '';
  const via =
    r.resolvedVia === 'link' ? `<p class="fine">Found the token address in your link.</p>` : r.resolvedVia === 'pool' ? `<p class="fine">Your link pointed to a trading pool, so we checked the token traded in it.</p>` : '';
  const real = r.verdict === 'copy' ? r.real : r.verdict === 'real' ? r.token : null;
  return `${via}<div class="verdict ${r.verdict}"><div class="badge">${ICON[r.verdict]}</div>
      <div><h2>${esc(r.headline)}</h2><p>${esc(r.summary)}</p></div></div>
    ${real ? realActions(real) : ''}
    ${cards}
    <div class="signals"><h3>What we found</h3>${signals}</div>
    ${list}
    ${t.name ? shareBar(r) : ''}`;
}

function renderName(r) {
  if (!r.results.length) return `<p class="empty">${esc(r.message || 'Nothing found.')}</p>`;
  const lead = r.realFound
    ? `<p class="lead">Several Solana tokens go by <b>${esc(r.query)}</b>. Only one is the established, listed token. Tap <b>Check</b> on any for the full picture.</p>`
    : `<p class="lead">We found these tokens for <b>${esc(r.query)}</b>, but none is listed on CoinGecko, so we can't point to a real one. Be careful.</p>`;
  const items = r.results
    .map(
      (t) => `<div class="item ${t.verdict}">${logo(t)}<div class="mid">
        <b>${esc(t.name)}</b> <small>${esc(t.symbol)}</small> <span class="pill ${t.verdict}">${esc(t.headline)}</span>
        <div class="meta">${money(t.liquidity)} in pools · ${ageText(t.age)} · ${esc(short(t.address))}</div></div>
        ${t.headline === 'The real one' ? `<a class="go good" href="${jupiter(t.address)}" target="_blank" rel="noopener">Get it ↗</a>` : ''}
        <button class="go" data-check="${esc(t.address)}">Check</button></div>`,
    )
    .join('');
  return `${lead}<div class="rank">${items}</div>`;
}

async function runCheck(q) {
  const out = $('#checkOut');
  if (!q.trim()) return;
  $('#q').value = q;
  history.replaceState(null, '', `?q=${encodeURIComponent(q)}`);
  out.innerHTML = loading('Asking CoinGecko and comparing look-alikes. This takes a few seconds…');
  try {
    const r = await api(`/api/check?q=${encodeURIComponent(q.trim())}`);
    out.innerHTML = r.kind === 'name' ? renderName(r) : renderAddress(r);
    if (r.kind === 'address' && r.address) history.replaceState(null, '', `?q=${encodeURIComponent(r.address)}`);
  } catch (e) {
    out.innerHTML = errBox(e.message);
  }
}

$('#checkForm').addEventListener('submit', (e) => {
  e.preventDefault();
  runCheck($('#q').value);
});
document.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-q]');
  if (chip) return runCheck(chip.dataset.q);
  const go = e.target.closest('[data-check]');
  if (go) {
    document.querySelector('.tab[data-tab=check]').click();
    return runCheck(go.dataset.check);
  }
  const cp = e.target.closest('[data-copy]');
  if (cp) {
    navigator.clipboard?.writeText(cp.dataset.copy);
    cp.textContent = 'Copied ✓';
    setTimeout(() => (cp.textContent = cp.dataset.label || 'copy'), 1500);
  }
});

// ---------- scan a wallet ----------
function renderWallet(r) {
  if (!r.tokens.length) return `<p class="empty">${esc(r.message || 'No tokens found in this wallet.')}</p>`;
  const s = r.summary;
  const head = s.copies
    ? `<div class="verdict copy"><div class="badge">!</div><div><h2>${s.copies} token${s.copies > 1 ? 's' : ''} in this wallet look like copies</h2><p>Worth about ${money(s.copyValue)}. Copies are often sent to wallets as bait. Don't connect to sites or approve anything they link to.</p></div></div>`
    : `<div class="verdict real"><div class="badge">✓</div><div><h2>No copies of well-known tokens found</h2><p>${s.unverified ? `${s.unverified} token${s.unverified > 1 ? 's are' : ' is'} not listed on CoinGecko, so we can't vouch for ${s.unverified > 1 ? 'them' : 'it'}.` : 'Everything here is listed on CoinGecko.'}</p></div></div>`;
  const rows = r.tokens
    .map(
      (t) => `<div class="item ${t.verdict}">${logo(t)}<div class="mid"><b>${esc(t.name || 'Unknown token')}</b> <small>${esc(t.symbol || short(t.address))}</small>
      <span class="pill ${t.verdict}">${t.verdict === 'copy' ? 'Looks like a copy' : t.verdict === 'real' ? 'Listed' : 'Not verified'}</span>
      <div class="meta">${esc(t.note)}${t.value != null ? ` · you hold ${money(t.value)}` : ''}</div></div>
      <button class="go" data-check="${esc(t.address)}">Details</button></div>`,
    )
    .join('');
  return `${head}
    <div class="summary" style="margin-top:14px">
      <div class="stat copy"><b>${s.copies}</b><span>look like copies</span></div>
      <div class="stat caution"><b>${s.unverified}</b><span>not verified</span></div>
      <div class="stat real"><b>${s.listed}</b><span>listed on CoinGecko</span></div></div>
    <div class="rank">${rows}</div>
    ${r.total > r.shown ? `<p class="empty">Showing ${r.shown} of ${r.total} tokens.</p>` : ''}`;
}

async function scan(address) {
  const out = $('#walletOut');
  out.innerHTML = loading('Reading your wallet and checking each token…');
  try {
    out.innerHTML = renderWallet(await api(`/api/wallet?address=${encodeURIComponent(address)}`));
  } catch (e) {
    out.innerHTML = errBox(e.message);
  }
}

$('#walletForm').addEventListener('submit', (e) => {
  e.preventDefault();
  if ($('#addr').value.trim()) scan($('#addr').value.trim());
});

$('#connect').addEventListener('click', async () => {
  const provider = window.phantom?.solana ?? window.solana;
  if (!provider?.isPhantom) {
    $('#walletOut').innerHTML = errBox('Phantom wallet was not found in this browser. Paste your wallet address instead.');
    return;
  }
  try {
    const { publicKey } = await provider.connect(); // read-only: shares the public address, nothing is signed
    const address = publicKey.toString();
    $('#addr').value = address;
    scan(address);
  } catch {
    $('#walletOut').innerHTML = errBox('The wallet connection was cancelled.');
  }
});

// ---------- deep links: /?q=bonk ----------
const initial = new URLSearchParams(location.search).get('q');
if (initial) runCheck(initial);
