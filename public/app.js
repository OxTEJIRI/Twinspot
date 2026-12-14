// Second Opinion front end: plain JavaScript, no build step.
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

// ---------- check a token ----------
function tokenCard(title, t, extra = '') {
  return `<div class="card"><h3>${esc(title)}</h3>
    <div class="tok">${logo(t)}<div><b>${esc(t.name || 'Unknown')}</b><small>${esc(t.symbol || '')}</small></div></div>
    <ul class="facts">
      <li><span>In trading pools</span><span>${money(t.liquidity)}</span></li>
      <li><span>Trading for</span><span>${ageText(t.age)}</span></li>
      <li><span>On CoinGecko</span><span>${t.cgId ? 'Yes' : 'No'}</span></li>
      ${extra}
    </ul>
    <div class="addr">${esc(t.address)}<button data-copy="${esc(t.address)}">copy</button></div></div>`;
}

function renderAddress(r) {
  const t = r.token;
  const cards = r.real
    ? `<div class="compare">${tokenCard('This token', t)}${tokenCard('The real one', r.real)}</div>`
    : t.name
      ? `<div class="compare one">${tokenCard(r.verdict === 'real' ? 'The token' : 'This token', t)}</div>`
      : '';
  const signals = r.signals
    .map((s) => `<div class="sig"><span class="dot ${s.level}"></span><div>${esc(s.text)}<small>source: ${esc(s.src)}</small></div></div>`)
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
  return `<div class="verdict ${r.verdict}"><div class="badge">${ICON[r.verdict]}</div>
      <div><h2>${esc(r.headline)}</h2><p>${esc(r.summary)}</p></div></div>
    ${cards}
    <div class="signals"><h3>What we found</h3>${signals}</div>
    ${list}`;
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
    cp.textContent = 'copied';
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
