// Twinspot front end: plain JavaScript, no build step.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const money = (n) => {
  if (n == null) return 'n/a';
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K`;
  if (n >= 1) return `$${n.toFixed(n >= 100 ? 0 : 2)}`;
  return n > 0 ? `$${n.toFixed(2)}` : '$0';
};
const price = (n) => (n == null ? '' : n >= 1 ? `$${n.toFixed(2)}` : n >= 0.01 ? `$${n.toFixed(3)}` : `$${n.toPrecision(2)}`);
const ageText = (d) => (d == null ? 'unknown' : d < 1 ? 'today' : d < 60 ? `${d} day${d === 1 ? '' : 's'}` : d < 730 ? `${Math.round(d / 30)} months` : `${(d / 365).toFixed(1)} years`);
const ago = (iso) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`;
};
const short = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '');
const host = (u) => String(u || '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

function pic(t, cls = '') {
  const letter = esc((t?.symbol || t?.name || '?').replace(/^\$/, '').slice(0, 1).toUpperCase());
  return t?.image
    ? `<img class="${cls}" src="${esc(t.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML='<span class=&quot;ph ${cls}&quot;>${letter}</span>'">`
    : `<span class="ph ${cls}">${letter}</span>`;
}

async function api(path) {
  const res = await fetch(path);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

// ---------- plain-English explainers ----------
const TIPS = {
  pools: 'Trading pools hold the money people trade against. If a pool is small, selling even a little can crash the price, or you may not be able to sell at all.',
  listed: 'Coingecko lists a token as a coin only after reviewing it. A listed token is the established one. Copies are almost never listed.',
  age: "How long ago the token's first trading pool appeared. Copies are usually days or weeks old. The real token has often been around for years.",
  mint: "Mint authority means the creator can still create new tokens whenever they like, which can water down everyone else's share.",
  freeze: "Freeze authority means the creator can lock your tokens so you can't move or sell them.",
  honeypot: "A honeypot lets you buy but stops you from selling. Your money goes in and can't come out.",
  holders: 'If a few wallets own most of the supply, they can sell all at once and crash the price.',
  links: "Copies often list the real project's website and X account so they look legitimate. Same links but a different token address is a red flag.",
  lookalike: 'A look-alike is a different token using the same name or logo. Only the token address is unique: always compare it.',
  address: "Every token has a unique address. Names and logos can be copied, but the address can't. This is what you check before buying.",
};
const tip = (key) => `<button class="tip" type="button" aria-label="What does this mean?" data-tip="${esc(TIPS[key])}">?</button>`;
const SIGNAL_TIPS = [
  [/website or X account|Official links/i, 'links'],
  [/mint unlimited/i, 'mint'],
  [/freeze/i, 'freeze'],
  [/honeypot/i, 'honeypot'],
  [/top 10 wallets/i, 'holders'],
  [/trading pools/i, 'pools'],
  [/listed on Coingecko|Not listed/i, 'listed'],
  [/same name|logo/i, 'lookalike'],
  [/old|Trading for|Brand new/i, 'age'],
];
const signalTip = (text) => {
  const hit = SIGNAL_TIPS.find(([re]) => re.test(text));
  return hit ? tip(hit[1]) : '';
};

// ---------- links out ----------
const jupiter = (mint) => `https://jup.ag/swap/SOL-${encodeURIComponent(mint)}`;
const geckoPage = (id) => `https://www.coingecko.com/en/coins/${encodeURIComponent(id)}`;
const resultLink = (address) => `${location.origin}/?q=${encodeURIComponent(address)}`;

function shareText(r) {
  const t = r.token;
  const name = t.name || 'this token';
  if (r.verdict === 'copy' && r.real) return `Heads up: this "${name}" (${short(t.address)}) looks like a copy. The real ${r.real.name} is ${r.real.address}. Checked with Twinspot:`;
  if (r.verdict === 'real') return `${name} (${short(t.address)}) checks out as the real one. Checked with Twinspot:`;
  return `Couldn't verify "${name}" (${short(t.address)}). Be careful before buying. Checked with Twinspot:`;
}
const xLink = (r) => `https://x.com/intent/post?text=${encodeURIComponent(shareText(r))}&url=${encodeURIComponent(resultLink(r.token.address))}`;

// ---------- attribution (Coingecko attribution guide: next to the data, linked) ----------
const CG_URL = 'https://www.coingecko.com/en/api?utm_source=twinspot&utm_medium=referral';
const GT_URL = 'https://www.geckoterminal.com/?utm_source=twinspot&utm_medium=referral';
const attribution = (extra = '') =>
  `<p class="attr">Token and market data: <a href="${CG_URL}" target="_blank" rel="noopener">Powered by Coingecko API</a> · <a href="${GT_URL}" target="_blank" rel="noopener">On-chain data provided by GeckoTerminal</a>${extra}</p>`;

// ---------- result: one token ----------
const ICON = {
  copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v6"/><path d="M12 17h.01"/></svg>',
  real: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9"/></svg>',
  caution: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14"/><path d="M12 17.5h.01"/></svg>',
};

function verdictPanel(r) {
  const real = r.verdict === 'copy' ? r.real : r.verdict === 'real' ? r.token : null;
  const label = { copy: 'VERDICT', real: 'VERDICT', caution: 'VERDICT' }[r.verdict];
  const getReal = real
    ? `<a class="btn white shine" href="${jupiter(real.address)}" target="_blank" rel="noopener">${r.verdict === 'copy' ? `Get the real ${esc(real.symbol || real.name)} on Jupiter ↗` : `Open ${esc(real.symbol || real.name)} on Jupiter ↗`}</a>`
    : '';
  const share = r.token.name
    ? `<div class="row"><a class="btn glass" href="${xLink(r)}" target="_blank" rel="noopener">${r.verdict === 'copy' ? 'Warn a friend' : 'Share on X'}</a><button class="btn glass" data-copy="${esc(resultLink(r.token.address))}" data-label="Copy link">Copy link</button></div>`
    : '';
  const fine = real ? `<p class="fine">Twinspot never trades for you. On Jupiter, check the address ends in <b>${esc(real.address.slice(-4))}</b>.</p>` : '';
  return `<section class="verdict ${r.verdict}">
    <div class="v-icon">${ICON[r.verdict]}</div>
    <div class="v-text"><small>${label}</small><h2>${esc(r.headline)}</h2><p>${esc(r.summary)}</p></div>
    <div class="v-actions">${getReal}${share}${fine}</div>
    ${r.verdict === 'copy' ? '<span class="stamp" aria-hidden="true">COPY</span>' : ''}
  </section>`;
}

function diffTable(r) {
  const t = r.token;
  const R = r.real;
  const ti = t.info || {};
  const ri = R.info || {};
  const links = (i) => [i.websites?.[0] && host(i.websites[0]), i.twitter && '@' + i.twitter].filter(Boolean).join(', ') || 'none on file';
  const borrowed = ri.websites && ((ti.twitter && ri.twitter && ti.twitter.toLowerCase() === ri.twitter.toLowerCase()) || (ti.websites || []).some((w) => (ri.websites || []).some((x) => host(x) === host(w))));
  const sameName = (R.reasons || []).includes('name');
  const sameLogo = (R.reasons || []).includes('logo');
  const row = (label, a, b, cls = '', key = false) => `<div class="lbl${key ? ' key' : ''}">${label}</div><div class="${cls ? 'cb ' + cls : ''}">${a}</div><div class="${cls ? 'rg ' + cls : ''}">${b}</div>`;
  return `<section class="card">
    <div class="card-head"><h3>Spot the difference</h3><span>What a copy can fake matches. What it can't, doesn't.</span></div>
    <div class="diff">
      <div class="h blank"></div>
      <div class="h who c-head">${pic(t)}<span><b>This token</b><small class="r">${r.verdict === 'copy' ? 'COPY' : 'CHECKED'}</small></span></div>
      <div class="h who r-head">${pic(R)}<span><b>The real one</b><small class="g">REAL</small></span></div>
      ${row('Name', esc(t.name), `${esc(R.name)} ${sameName ? '<span class="pill same">same</span>' : ''}`)}
      ${row('Logo', pic(t, 'tiny'), `${pic(R, 'tiny')} ${sameLogo ? '<span class="pill same">same</span>' : ''}`)}
      ${R.info ? row(`Website and X ${tip('links')}`, esc(links(ti)), `${esc(links(ri))} ${borrowed ? '<span class="pill borrowed">borrowed</span>' : ''}`) : ''}
      ${row(`Token address ${tip('address')}`, esc(short(t.address)), esc(short(R.address)), 'mono', true)}
      ${row(`Money in pools ${tip('pools')}`, money(t.liquidity), money(R.liquidity), 'x')}
      ${row(`Trading for ${tip('age')}`, ageText(t.age), ageText(R.age), 'x')}
      ${row(`Listed on Coingecko ${tip('listed')}`, t.cgId ? 'Yes' : 'No', R.cgId ? 'Yes' : 'No', 'x')}
    </div>
  </section>`;
}

function factsCard(r) {
  const t = r.token;
  if (!t.name) return '';
  return `<section class="card facts-card">
    <div class="who">${pic(t)}<div><b>${esc(t.name)}</b><span class="fine">${esc(t.symbol || '')}</span></div></div>
    <div class="stats">
      <div class="stat"><span>In trading pools ${tip('pools')}</span><b>${money(t.liquidity)}</b></div>
      <div class="stat"><span>Trading for ${tip('age')}</span><b>${ageText(t.age)}</b></div>
      <div class="stat"><span>On Coingecko ${tip('listed')}</span><b>${t.cgId ? 'Yes' : 'No'}</b></div>
      ${t.price != null ? `<div class="stat"><span>Price</span><b>${price(t.price)}</b></div>` : ''}
    </div>
    <div class="addr" style="flex-basis:100%">${esc(t.address)} <button data-copy="${esc(t.address)}" data-label="Copy">Copy</button> ${tip('address')}</div>
  </section>`;
}

function renderAddress(r) {
  const via = r.resolvedVia === 'link' ? '<p class="via">Found the token address in your link.</p>' : r.resolvedVia === 'pool' ? '<p class="via">Your link pointed to a trading pool, so we checked the token traded in it.</p>' : '';
  const signals = r.signals.map((s) => `<div class="sig"><span class="dot ${s.level}"></span><div>${esc(s.text)} ${signalTip(s.text)}<small>source: Coingecko ${esc(s.src.replace(/^GET /, ''))}</small></div></div>`).join('');
  const others = (r.lookalikes || []).filter((l) => !r.real || l.address !== r.real.address).slice(0, 6);
  const side = `<aside>
      <div class="side-dark"><b>What is a copy?</b><p>Copies use a famous token's name and logo so people buy the wrong one. The address is the only thing they can't copy. Always check it.</p></div>
      ${others.length ? `<div class="card mini"><b>Other look-alikes</b>${others.map((l) => `<div class="mini-row">${pic(l)}<span class="grow">${esc(l.name)} <span class="fine">${esc(l.symbol)}</span></span><span class="pill ${l.cgId ? 'real' : 'copy'}">${l.cgId ? 'Listed' : 'Not listed'}</span><button data-check="${esc(l.address)}">Check</button></div>`).join('')}</div>` : ''}
    </aside>`;
  return `${via}${verdictPanel(r)}
    ${r.real ? diffTable(r) : factsCard(r)}
    <div class="split"><section class="card"><div class="card-head"><h3>What we found</h3></div>${signals}</section>${side}</div>
    ${attribution()}`;
}

function renderName(r) {
  if (!r.results.length) return `<div class="card"><p class="lead">${esc(r.message || 'Nothing found.')}</p></div>`;
  const lead = r.realFound
    ? `Several Solana tokens go by <b>${esc(r.query)}</b>. Only one is the established, listed token.`
    : `We found these tokens for <b>${esc(r.query)}</b>, but none is listed on Coingecko, so we can't point to a real one. Be careful.`;
  const items = r.results
    .map((t, i) => `<div class="item ${t.verdict}" style="animation-delay:${i * 60}ms">${pic(t)}<div class="mid">
        <b>${esc(t.name)}</b> <span class="fine">${esc(t.symbol)}</span> <span class="pill ${t.verdict}">${esc(t.headline)}</span>
        <div class="meta">${money(t.liquidity)} in pools · ${ageText(t.age)} · ${esc(short(t.address))}</div></div>
        <div class="acts">${t.headline === 'The real one' ? `<a class="btn primary small" style="height:auto" href="${jupiter(t.address)}" target="_blank" rel="noopener">Get it ↗</a>` : ''}<button class="btn ghost small" data-check="${esc(t.address)}">Check</button></div></div>`)
    .join('');
  return `<section class="card"><div class="card-head"><h3>Which one is the real ${esc(r.query)}?</h3></div><p class="lead" style="margin-bottom:16px">${lead}</p><div class="rank">${items}</div></section>${attribution()}`;
}

function renderWallet(r) {
  if (!r.tokens.length) return `<div class="card"><p class="lead">${esc(r.message || 'No tokens found in this wallet.')}</p></div>`;
  const s = r.summary;
  const head = s.copies
    ? `<section class="verdict copy"><div class="v-icon">${ICON.copy}</div><div class="v-text"><small>WALLET SCAN</small><h2>${s.copies} token${s.copies > 1 ? 's' : ''} here look${s.copies > 1 ? '' : 's'} like ${s.copies > 1 ? 'copies' : 'a copy'}</h2><p>Worth about ${money(s.copyValue)}. Copies are often sent to wallets as bait. Don't visit sites or approve anything they point to.</p></div></section>`
    : `<section class="verdict real"><div class="v-icon">${ICON.real}</div><div class="v-text"><small>WALLET SCAN</small><h2>No copies of well-known tokens found</h2><p>${s.unverified ? `${s.unverified} token${s.unverified > 1 ? 's are' : ' is'} not listed on Coingecko, so we can't vouch for ${s.unverified > 1 ? 'them' : 'it'}.` : 'Everything here is listed on Coingecko.'}</p></div></section>`;
  const rows = r.tokens
    .map((t, i) => `<div class="item ${t.verdict}" style="animation-delay:${i * 40}ms">${pic(t)}<div class="mid"><b>${esc(t.name || 'Unknown token')}</b> <span class="fine">${esc(t.symbol || short(t.address))}</span>
      <span class="pill ${t.verdict}">${t.verdict === 'copy' ? 'Looks like a copy' : t.verdict === 'real' ? 'Listed' : 'Not verified'}</span>
      <div class="meta">${esc(t.note)}${t.value != null ? ` · you hold ${money(t.value)}` : ''}</div></div>
      <div class="acts"><button class="btn ghost small" data-check="${esc(t.address)}">Details</button></div></div>`)
    .join('');
  return `${head}
    <div class="summary"><div class="stat copy"><b>${s.copies}</b><span>look like copies</span></div><div class="stat caution"><b>${s.unverified}</b><span>not verified</span></div><div class="stat real"><b>${s.listed}</b><span>listed</span></div></div>
    <section class="card"><div class="card-head"><h3>Your tokens</h3><span>${r.total > r.shown ? `Showing ${r.shown} of ${r.total}` : `${r.total} token${r.total === 1 ? '' : 's'}`}</span></div><div class="rank">${rows}</div></section>
    ${attribution(' · Wallet balances read from Solana')}`;
}

// ---------- running a check ----------
const out = $('#results');
let mode = 'check';
const loading = (title, sub) => `<div class="loading"><div class="orb"><i></i><i></i></div><div><b>${esc(title)}</b><span>${esc(sub)}</span></div></div>`;
const errBox = (msg) => `<div class="err"><b>Something went wrong.</b> ${esc(msg)}</div>`;
const showResults = () => out.scrollIntoView({ behavior: 'smooth', block: 'start' });

async function runCheck(q) {
  q = String(q || '').trim();
  if (!q) return $('#q').focus();
  setMode('check');
  $('#q').value = q;
  history.replaceState(null, '', `?q=${encodeURIComponent(q)}`);
  out.innerHTML = loading('Looking for twins…', 'Asking Coingecko and comparing every look-alike.');
  showResults();
  try {
    const r = await api(`/api/check?q=${encodeURIComponent(q)}`);
    out.innerHTML = r.kind === 'name' ? renderName(r) : renderAddress(r);
    if (r.kind === 'address' && r.address) history.replaceState(null, '', `?q=${encodeURIComponent(r.address)}`);
  } catch (e) {
    out.innerHTML = errBox(e.message);
  }
}

async function scan(address) {
  address = String(address || '').trim();
  if (!address) return $('#q').focus();
  setMode('wallet');
  $('#q').value = address;
  out.innerHTML = loading('Scanning the wallet…', 'Reading its tokens from Solana and checking each one.');
  showResults();
  try {
    out.innerHTML = renderWallet(await api(`/api/wallet?address=${encodeURIComponent(address)}`));
  } catch (e) {
    out.innerHTML = errBox(e.message);
  }
}

function setMode(m, focusName = false) {
  mode = m;
  $$('.seg button').forEach((b) => {
    const on = b.dataset.mode === m;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on);
  });
  $('#checkFoot').hidden = m !== 'check';
  $('#walletFoot').hidden = m !== 'wallet';
  $('#go').textContent = m === 'wallet' ? 'Scan' : 'Check';
  const narrow = innerWidth < 640;
  $('#q').placeholder = m === 'wallet' ? (narrow ? 'Wallet address or link' : 'Paste a wallet address or Solscan link') : focusName ? 'Type a name, like dogwifhat' : narrow ? 'Address, link or name' : 'Paste an address or link, or type a name like BONK';
}

$('#searchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  mode === 'wallet' ? scan($('#q').value) : runCheck($('#q').value);
});

$('#connect').addEventListener('click', async () => {
  const provider = window.phantom?.solana ?? window.solana;
  if (!provider?.isPhantom) {
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const inPhantom = `https://phantom.app/ul/browse/${encodeURIComponent(location.href)}?ref=${encodeURIComponent(location.origin)}`;
    out.innerHTML = mobile
      ? `<div class="card phantom-help"><h3>Open Twinspot in Phantom</h3><p class="lead">On a phone, Phantom can only connect inside its own browser. Open Twinspot there, then tap Connect Phantom again. Or paste your wallet address in the box above.</p><a class="btn primary" href="${inPhantom}">Open in Phantom</a></div>`
      : errBox('Phantom was not found in this browser. Install the Phantom extension, or paste your wallet address instead.');
    return showResults();
  }
  try {
    const { publicKey } = await provider.connect(); // read-only: shares the public address, nothing is signed
    scan(publicKey.toString());
  } catch {
    out.innerHTML = errBox('The wallet connection was cancelled.');
  }
});

document.addEventListener('click', (e) => {
  const q = e.target.closest('[data-q]');
  if (q) return runCheck(q.dataset.q);
  const chk = e.target.closest('[data-check]');
  if (chk) return runCheck(chk.dataset.check);
  const tk = e.target.closest('[data-tk]');
  if (tk) return runCheck(tk.dataset.tk);
  const m = e.target.closest('[data-mode]');
  if (m) {
    if (m.tagName === 'A') e.preventDefault();
    setMode(m.dataset.mode, m.dataset.focus === 'name');
    closeMenu();
    $('#check').scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => $('#q').focus({ preventScroll: true }), 350);
    return;
  }
  const cp = e.target.closest('[data-copy]');
  if (cp) {
    navigator.clipboard?.writeText(cp.dataset.copy);
    cp.textContent = 'Copied ✓';
    setTimeout(() => (cp.textContent = cp.dataset.label || 'Copy'), 1500);
  }
});

// ---------- mobile menu ----------
const nav = $('.nav');
function closeMenu() {
  nav.classList.remove('open');
  $('#menuBtn').setAttribute('aria-expanded', 'false');
}
$('#menuBtn').addEventListener('click', () => {
  const open = nav.classList.toggle('open');
  $('#menuBtn').setAttribute('aria-expanded', open);
});
$$('#navLinks a').forEach((a) => a.addEventListener('click', closeMenu));

// ---------- live strip of verified originals ----------
async function loadTicker() {
  try {
    const { tokens } = await api('/api/originals');
    if (!tokens?.length) throw new Error('no prices');
    const items = tokens
      .map((t) => `<button class="tk" data-tk="${esc(t.address)}" title="Check ${esc(t.name)}">${pic(t)}<span>${esc(t.name)}</span> <b>${price(t.price)}</b> <small>${esc(short(t.address))}</small></button>`)
      .join('');
    const label = '<span class="tk-label">VERIFIED ORIGINALS · LIVE</span>';
    $('#ticker').innerHTML = label + items + label + items; // doubled for a seamless loop
  } catch {
    $('.ticker').hidden = true;
  }
}

// ---------- copy radar ----------
async function loadRadar() {
  const list = $('#radarList');
  try {
    const r = await api('/api/radar');
    const found = r.found ?? r.items.length;
    $('#radarMeta').textContent = `Scanned the ${r.scannedPools} newest Solana pools ${ago(r.at)}. ${found} look-alike${found === 1 ? '' : 's'} found.`;
    list.innerHTML = r.items.length
      ? r.items
          .map((i, n) => `<button class="rrow" data-check="${esc(i.address)}" style="animation-delay:${n * 60}ms">
            <span class="pics">${pic(i.copies)}${pic(i)}</span>
            <span class="mid"><b>${esc(i.name)}</b> <span class="fine">${esc(i.symbol)}</span><span class="meta" style="display:block">Named like ${esc(i.copies.name)} · ${i.liquidity >= 1 ? `${money(i.liquidity)} in pools` : 'no money in pools'}${i.count > 1 ? ` · ${i.count} new tokens with this name` : ''}</span></span>
            ${i.created ? `<time datetime="${esc(i.created)}">${ago(i.created)}</time>` : ''}
            <span class="pill copy">LOOK-ALIKE</span></button>`)
          .join('')
      : '<p class="lead">No look-alikes in the newest pools right now. That changes fast: check back in a minute.</p>';
  } catch (e) {
    $('#radarMeta').textContent = '';
    list.innerHTML = `<p class="lead">The radar couldn't load right now. ${esc(e.message)}</p>`;
  }
}

// ---------- scroll reveal ----------
const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => entries.forEach((en) => en.isIntersecting && (en.target.classList.add('in'), io.unobserve(en.target))), { threshold: 0.12 }) : null;
$$('.reveal').forEach((el) => (io ? io.observe(el) : el.classList.add('in')));

// ---------- start ----------
setMode('check');
loadTicker();
loadRadar();
setInterval(loadRadar, 60_000);
const initial = new URLSearchParams(location.search).get('q');
if (initial) runCheck(initial);
