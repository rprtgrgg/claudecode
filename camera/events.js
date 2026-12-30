/* The organizer's page: make an event, get its QR code and links, delete it. Opened with a private link (#o=...). */
{
const $ = i => document.getElementById(i), M = $('main'), HOME = new URL('../', document.baseURI).href.split(/[?#]/)[0] + (/^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? 'index.html' : '');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]), pad = n => String(n).padStart(2, '0');
const day = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }, long = d => d.toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'}), n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
const what = e => [e.photos && n(e.photos, 'photo'), e.messages && n(e.messages, 'video message')].filter(Boolean).join(' and ');
const gone = e => new Date(new Date(e.until) - 864e5).toLocaleDateString('en-US', {month: 'long', day: 'numeric', year: 'numeric'});
const mem = {get: k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} }};
const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>';
let KEY = '', list = [], cur = '', tt, ST = {}, later = false, byLink = false;
const readKey = s => (/(?:^|[#&?]o=)([a-f0-9]{40,})/.exec(s.trim()) || [])[1] || '';
const toast = m => { $('toast').textContent = m; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 2800); };
async function api(fn, args) {
  const c = new AbortController, t = setTimeout(() => c.abort(), 25000);
  try { const r = await fetch(`${KAPI}/rest/v1/rpc/${fn}`, {method: 'POST', signal: c.signal, headers: {apikey: KKEY, 'Content-Type': 'application/json'}, body: JSON.stringify(args)}); if (!r.ok) throw Object.assign(new Error(fn + ' ' + r.status), {status: r.status}); return await r.json(); } finally { clearTimeout(t); }
}
const top0 = () => scrollTo(0, 0);
/* ---------- screens ---------- */
const PW = (id, label, auto, hint) => `<label>${label}<span class="mus"><input id="${id}" type="password" autocomplete="${auto}" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="72"><button type="button" class="btn two" data-see="${id}" aria-label="Show ${label.toLowerCase()}">Show</button></span>${hint ? `<small>${hint}</small>` : ''}</label>`;
const NAME = v => `<label>Username<input id="un" name="username" value="${esc(v || '')}" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="30"></label>`;
const see = () => M.querySelectorAll('[data-see]').forEach(b => b.onclick = () => { const i = $(b.dataset.see), on = i.type === 'password'; i.type = on ? 'text' : 'password'; b.textContent = on ? 'Hide' : 'Show'; });
const bad = (m, id) => { $('er').textContent = m; $('er').hidden = !m; M.querySelectorAll('[aria-invalid]').forEach(i => i.removeAttribute('aria-invalid')); if (id) { $(id).setAttribute('aria-invalid', 'true'); $(id).focus(); } };
const WAIT = 'Too many wrong tries. Wait 15 minutes, then try again.', NET = 'It did not go through. Check your internet, then try again.';
M.addEventListener('input', () => { if ($('er') && !$('er').hidden) bad(''); });
/* sign in with a username and password; the private link is the spare key */
function locked(msg) {
  $('who').textContent = ''; KEY = ''; ST = {};
  M.innerHTML = `<h1>Sign in</h1><p class="soft" style="margin:10px 0 24px;max-width:34em">${esc(msg || 'Your events and booking requests are in here.')}</p><form id="lf" novalidate>${NAME(mem.get('kislap.user'))}${PW('pw', 'Password', 'current-password')}<p id="er" class="er" role="alert" hidden></p><div><button class="btn">Sign in</button></div></form><details class="more" style="margin-top:36px;max-width:640px"><summary>No password yet, or forgot it?</summary><form id="kf" style="padding:2px 0 24px"><p class="soft">Open your private organizer link, or paste it here. Then you can make a new password.</p><label>Private organizer link<input id="ki" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="url"></label><div><button class="btn two">Open with my link</button></div></form></details>`;
  see(); top0();
  $('lf').onsubmit = async e => {
    e.preventDefault(); const u = $('un').value.trim(), w = $('pw').value, b = M.querySelector('#lf .btn:not(.two)'); if (!u) return bad('Type your username.', 'un'); if (!w) return bad('Type your password.', 'pw');
    bad(''); b.disabled = true; b.textContent = 'Signing in…'; let r; try { r = await api('k_login', {p_login: u, p_pass: w}); } catch (x) { r = {error: 'net'}; }
    if (r.ok) { KEY = r.key; mem.set('kislap.user', u.toLowerCase()); return load(); }
    b.disabled = false; b.textContent = 'Sign in'; r.error === 'wrong' ? bad('Wrong username or password.', 'pw') : bad(r.error === 'slow' ? WAIT : NET);
  };
  $('kf').onsubmit = e => { e.preventDefault(); const k = readKey($('ki').value); if (!k) return toast('That link is not complete. Copy it again.'); KEY = byLink = k; load(); };
}
/* make a password, or change it */
function setup() {
  cur = 'setup'; const ask = ST.has && !ST.link;
  M.innerHTML = `${ST.has ? `<button class="back" id="bk">${BACK}Your events</button>` : ''}<h1>${ST.has ? 'Change your password' : 'Make your password'}</h1><p class="soft" style="margin:10px 0 24px;max-width:34em">${ST.has ? 'Your other phones and computers will be signed out.' : 'Next time, just open events.kislapp.com and sign in. Keep your private link somewhere safe. It is your spare key if you forget the password.'}</p><form id="pf" novalidate>${NAME(ST.login || ST.name)}${ask ? PW('po', 'Current password', 'current-password') : ''}${PW('pw', 'New password', 'new-password', 'At least 8 characters. Do not use one from another account.')}<p id="er" class="er" role="alert" hidden></p><div class="row"><button class="btn">Save password</button>${ST.has ? '' : '<button type="button" class="btn two" id="nn">Not now</button>'}</div></form>`;
  see(); top0(); if ($('bk')) $('bk').onclick = events; if ($('nn')) $('nn').onclick = () => { later = true; events(); };
  $('pf').onsubmit = async e => {
    e.preventDefault(); const u = $('un').value.trim(), w = $('pw').value, o = ask ? $('po').value : null, b = M.querySelector('#pf .btn:not(.two)');
    if (!/^[a-z0-9][a-z0-9._-]{2,29}$/i.test(u)) return bad('Use 3 to 30 letters or numbers for the username, with no spaces.', 'un'); if (ask && !o) return bad('Type your current password.', 'po'); if (w.length < 8) return bad('Use at least 8 characters.', 'pw');
    bad(''); b.disabled = true; b.textContent = 'Saving…'; let r; try { r = await api('k_set_login', {p_org: KEY, p_login: u, p_pass: w, p_old: o}); } catch (x) { r = {error: 'net'}; }
    if (r.ok) { KEY = r.key; mem.set('kislap.user', r.login); await load(); return toast('Password saved'); }
    b.disabled = false; b.textContent = 'Save password'; const [m, id] = {wrong: ['That is not your current password.', 'po'], taken: ['Someone already uses that username. Choose another.', 'un'], bad_name: ['Use 3 to 30 letters or numbers for the username, with no spaces.', 'un'], short: ['Use at least 8 characters.', 'pw'], long: ['That password is too long.', 'pw'], easy: ['That one is too easy to guess. Choose another.', 'pw'], slow: [WAIT]}[r.error] || [NET]; bad(m, id);
  };
}
function offline() { M.innerHTML = '<h1>No connection</h1><p class="soft" style="margin:10px 0 20px">Your events are safe. Check your internet, then try again.</p><button class="btn" id="re">Try again</button>'; $('re').onclick = () => load(); }
async function load(open) {
  let r, t; try { [r, t] = await Promise.all([api('k_my_events', {p_org: KEY}), api('k_login_state', {p_org: KEY})]); } catch (e) { return offline(); }
  if (r.error) { mem.set('kislap.org', ''); return locked(KEY === byLink ? 'That private link does not work. Copy it again and paste it below.' : 'You were signed out. Sign in again.'); }
  mem.set('kislap.org', KEY); list = r.events; $('who').textContent = r.name; ST = {...t, name: r.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '')};
  if (ST.link && !ST.has && !later && !open) return setup();
  const e = open && list.find(x => x.slug === open); e ? details(e) : events();
}
function events() {
  cur = ''; const today = new Date; today.setHours(0, 0, 0, 0);
  M.innerHTML = `<section id="req" hidden></section><div class="head"><h1>Your events</h1><button class="btn" id="new">New event</button></div>` + (list.length ? '<div class="list"></div>' : '<div class="empty"><h2>No events yet</h2><p class="soft">Make one and you get its QR code and links right away.</p></div>') + `<div class="end"><div class="row"><button class="btn two sm" id="cp">${ST.has ? 'Change password' : 'Make a password'}</button><button class="btn two sm" id="out">Sign out</button></div></div>`;
  $('new').onclick = form; $('cp').onclick = setup; $('out').onclick = () => { api('k_logout', {p_org: KEY}).catch(() => {}); mem.set('kislap.org', ''); locked('You are signed out on this device.'); };
  const up = list.filter(e => day(e.date) >= today), past = list.filter(e => day(e.date) < today).reverse(), L = M.querySelector('.list');
  for (const e of [...up, ...past]) { const d = day(e.date), b = document.createElement('button'); b.className = 'ev'; b.innerHTML = `<span class="d">${d.toLocaleDateString('en-US', {month: 'short'})}<b>${d.getDate()}</b></span><span><strong>${esc(e.name)}</strong>${e.photos ? `${n(e.photos, 'photo')} from ${n(e.guests, 'guest')}` : 'No photos yet'}${e.messages ? `, ${n(e.messages, 'video message')}` : ''}. ${e.is_open ? 'Album open.' : 'Album locked.'}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>`; b.onclick = () => details(e); L.append(b); }
  top0(); requests();
}
/* people who asked for a date on the website */
async function requests() {
  let r; try { r = await api('k_bookings', {p_org: KEY}); } catch (e) { return; } const box = $('req'); if (!box || cur || !Array.isArray(r) || !r.length) return;
  const fresh = r.filter(b => b.status === 'new'), old = r.filter(b => b.status !== 'new'), tel = c => /^[+\d][\d\s().-]{6,}$/.test(c) ? c.replace(/[^+\d]/g, '') : '', ago = t => { const m = (Date.now() - new Date(t)) / 6e4; return m < 2 ? 'just now' : m < 60 ? `${m | 0} minutes ago` : m < 1440 ? `${n(m / 60 | 0, 'hour')} ago` : `${n(m / 1440 | 0, 'day')} ago`; };
  const row = b => `<li data-id="${b.id}"><h3>${esc(b.name)}</h3><p>${esc(b.kind === 'Supplier' ? 'Supplier' : b.kind || 'Party')}, ${long(day(b.event_date))}. Up to ${b.guests} guests${b.price ? `, \u20b1${Number(b.price).toLocaleString('en-US')}` : ''}. Asked ${ago(b.created_at)}.</p><div class="row">${tel(b.contact) ? `<a class="btn sm" href="tel:${tel(b.contact)}">Call ${esc(b.contact)}</a>` : ''}<button class="btn two sm" data-c>${tel(b.contact) ? 'Copy number' : `Copy \u201c${esc(b.contact)}\u201d`}</button><button class="btn two sm" data-d="${b.status === 'new' ? 'done' : 'new'}">${b.status === 'new' ? 'Mark as answered' : 'Move back'}</button>${b.status === 'new' ? '' : '<button class="btn bad sm" data-d="delete">Delete</button>'}</div></li>`;
  box.innerHTML = `<h2>${fresh.length ? n(fresh.length, 'booking request') : 'No new booking requests'}</h2>${fresh.length ? `<ul>${fresh.map(row).join('')}</ul>` : ''}${old.length ? `<details class="more"><summary>Answered (${old.length})</summary><div><ul>${old.map(row).join('')}</ul></div></details>` : ''}`; box.hidden = false;
  box.querySelectorAll('li').forEach(li => { const b = r.find(x => x.id === li.dataset.id); li.querySelector('[data-c]').onclick = async () => { try { await navigator.clipboard.writeText(b.contact); toast('Copied'); } catch (x) { prompt('Copy this', b.contact); } };
    li.querySelectorAll('[data-d]').forEach(k => k.onclick = async () => { k.disabled = true; try { const q = await api('k_booking', {p_org: KEY, p_id: b.id, p_do: k.dataset.d}); if (q.error) throw 0; toast({done: 'Marked as answered', new: 'Moved back', delete: 'Deleted'}[k.dataset.d]); box.hidden = true; requests(); } catch (x) { k.disabled = false; toast('No connection. Try again.'); } }); });
}
function form() {
  const t = new Date, iso = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; let logo = mem.get('kislap.org.logo');
  M.innerHTML = `<button class="back" id="bk">${BACK}Your events</button><h1>New event</h1><p class="soft" style="margin:10px 0 26px">The host can change all of this later.</p><form id="nf" novalidate autocomplete="off">
<label>Event name<input id="name" maxlength="42" placeholder="Mia\u2019s 18th Birthday" required></label>
<div class="duo"><label>Event date<input id="date" type="date" value="${iso}" min="${iso}" required></label><label>Shots per guest<select id="shots"><option>8</option><option selected>12</option><option>16</option><option>24</option></select></label></div>
<label>Who is it for?<input id="msg_for" maxlength="24" placeholder="Celebrant\u2019s name"><small>Guests can leave this person a video message.</small></label>
<div><details class="more"><summary>Your business name or logo</summary><div><label>Name, printed on every photo<input id="brand" maxlength="32" value="${esc((mem.get('kislap.org.brand') || '').replace(/\bKislap\b/g, 'Kislapp'))}"></label>
<div class="lab">Logo (replaces the name)<div class="lgo"><img id="lp" alt="Your logo" hidden><button type="button" class="btn two sm" id="lb">Choose a logo</button><button type="button" class="btn bad sm" id="lx" hidden>Remove logo</button></div><input type="file" id="lf" accept="image/*" hidden></div></div></details>
<details class="more"><summary>Music</summary><div><label>Kind of event<select id="kind">${KMusic.kinds()}</select></label><div class="lab"><label for="music">Song</label><div class="mus"><select id="music">${KMusic.options()}</select><button type="button" class="btn two sm" id="ear">Listen</button></div></div><p id="earp" class="soft" role="status" style="margin:-6px 0 0;font-size:14.5px" hidden></p></div></details>
<details class="more"><summary>Album and video messages</summary><div><label>Album opens<select id="open"><option value="next">Host opens it, or 9 AM next day</option><option value="now">Right away</option></select></label>
<label>Video messages<select id="msg_secs"><option value="0">Off</option><option value="30">Up to 30 seconds</option><option value="60" selected>Up to 1 minute</option><option value="120">Up to 2 minutes</option></select></label>
<label>Delete all photos and videos<select id="keep"><option value="7">7 days after the event</option><option value="30" selected>30 days after the event</option><option value="60">60 days after the event</option><option value="90">90 days after the event</option></select><small>Guests see this date. The host can save everything before then.</small></label></div></details></div>
<div><button class="btn" id="go">Create event</button></div></form>`;
  const paint = () => { $('lp').hidden = $('lx').hidden = !logo; if (logo) $('lp').src = logo; }; paint(); $('bk').onclick = () => { KMusic.hush(); events(); }; $('name').focus(); top0();
  /* the kind of event follows the name until it is chosen by hand */
  let chosen = false; const ear = m => { $('earp').textContent = m; $('earp').hidden = !m; }; $('kind').value = 'birthday'; $('name').addEventListener('input', () => { if (!chosen && $('name').value.trim()) $('kind').value = KMusic.guess($('name').value); }); $('kind').onchange = () => { chosen = true; KMusic.hush(); ear(''); }; $('music').onchange = () => { KMusic.hush(); ear(''); }; $('ear').onclick = () => KMusic.listen($('ear'), {name: $('name').value, kind: $('kind').value, music: $('music').value}, ear);
  $('lb').onclick = () => $('lf').click(); $('lx').onclick = () => { logo = ''; paint(); };
  $('lf').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const i = new Image, u = URL.createObjectURL(f); i.onerror = () => toast('That logo could not be opened. Try a PNG or JPG.');
    i.onload = () => { let z = 480, c; do { const k = Math.min(1, z / Math.max(i.naturalWidth, i.naturalHeight)); c = document.createElement('canvas'); c.width = Math.max(1, i.naturalWidth * k | 0); c.height = Math.max(1, i.naturalHeight * k | 0); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); logo = c.toDataURL('image/png'); z *= .7; } while (logo.length > 150000 && z > 60); URL.revokeObjectURL(u); paint(); }; i.src = u; };
  $('nf').oninput = e => e.target.removeAttribute('aria-invalid');
  $('nf').onsubmit = async e => {
    e.preventDefault(); const bad = k => { $(k).setAttribute('aria-invalid', 'true'); $(k).focus(); }; ['name', 'date'].forEach(k => $(k).removeAttribute('aria-invalid'));
    if (!$('name').value.trim()) { toast('Give the event a name.'); return bad('name'); } if (!$('date').value) { toast('Choose the event date.'); return bad('date'); }
    const s = {logo}; for (const k of ['name', 'date', 'shots', 'open', 'msg_secs', 'msg_for', 'brand', 'keep', 'kind', 'music']) s[k] = $(k).value; KMusic.hush(); $('go').disabled = true; $('go').textContent = 'Creating\u2026';
    try { const r = await api('k_new_event', {p_org: KEY, p_set: s}); if (r.error) { toast({no_name: 'Give the event a name.', bad_date: 'That date is not possible. Choose today or later.', too_many: 'You have too many events. Delete an old one first.'}[r.error] || 'This organizer link no longer works.'); if (r.error === 'bad_date') bad('date'); }
      else { mem.set('kislap.org.brand', s.brand.trim()); mem.set('kislap.org.logo', logo); await load(r.slug); toast('Your event is ready'); return; } } catch (x) { toast('No connection. The event was not created, try again.'); }
    $('go').disabled = false; $('go').textContent = 'Create event';
  };
}
async function details(e) {
  cur = e.slug; const g = `${HOME}?e=${e.slug}`, L = {guest: g, host: `${g}#h=${e.host_key}`, screen: `${g}&show`, gift: `${g}&gift#m=${e.gift_key}`};
  const box = (k, title, text, btn) => `<section class="lk"><h3>${title}</h3><p>${text}</p><div class="row">${btn || ''}<button class="btn two sm" data-copy="${k}">Copy link</button><button class="btn two sm" data-share="${k}" hidden>Share</button></div></section>`;
  M.innerHTML = `<button class="back" id="bk">${BACK}Your events</button><h1>${esc(e.name)}</h1><p class="soft" style="margin-top:10px">${long(day(e.date))}. ${e.photos ? `${n(e.photos, 'photo')} from ${n(e.guests, 'guest')}` : 'No photos yet'}${e.messages ? ` and ${n(e.messages, 'video message')}` : ''}.</p>
<div class="sheet"><div class="cd"><canvas id="card" role="img" aria-label="Table card with the QR code"></canvas><button class="btn" id="sc">Save table card</button><button class="btn two" id="sq">Save QR code only</button></div><div>
${box('host', 'Host', 'Opens the album and runs the party. Private, so send it only to the host.', `<a class="btn sm" href="${esc(L.host)}" target="_blank" rel="noopener">Open as host</a>`)}
${box('screen', 'Big screen', 'For the laptop on the projector or TV. Click the screen once, so the browser allows sound.')}
${box('guest', 'Guests', 'The same as the QR code. Good for group chats.')}
${e.msg_secs ? box('gift', 'Celebrant', `The recap${e.msg_for ? ` for ${esc(e.msg_for)}` : ''}. Private, so send it after the party.`) : ''}
</div></div><div class="end"><p class="soft">Everything in this event is deleted on ${gone(e)}. The host can change that date.</p><button class="btn bad sm" id="dl">Delete this event now</button></div>`;
  $('bk').onclick = () => load(); top0();
  M.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { const u = L[b.dataset.copy]; try { await navigator.clipboard.writeText(u); toast('Link copied'); } catch (x) { prompt('Copy this link', u); } });
  if (navigator.share) M.querySelectorAll('[data-share]').forEach(b => { b.hidden = false; b.onclick = () => navigator.share({title: e.name, url: L[b.dataset.share]}).catch(() => {}); });
  $('dl').onclick = () => { $('dp').textContent = `${e.name} closes right away for everyone. ${what(e) ? `This deletes ${what(e)}. ` : ''}This cannot be undone.`; $('dy').onclick = () => wipe(e); $('del').showModal(); };
  /* the card, with the logo when there is one */
  let lg = null; try { const v = await api('k_event', {p_slug: e.slug, p_key: e.host_key}); if (v?.logo) lg = await new Promise(r => { const i = new Image; i.onload = () => r(i); i.onerror = () => r(null); i.src = v.logo; }); } catch (x) {}
  try { await Promise.race([Promise.all(['600 30px Figtree', '500 30px Figtree'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 4000))]); } catch (x) {}
  if (cur !== e.slug || !$('card')) return; const c = $('card'); tableCard(c, {name: e.name, brand: e.brand, logo: lg}, g, e.shots, e.open === 'next' ? 'host' : 'now');
  $('sc').onclick = () => save(c, `kislapp-card-${e.slug}.png`);
  $('sq').onclick = () => { const r = qrcode(0, 'M'); r.addData(g); r.make(); const k = r.getModuleCount(), z = Math.floor(1200 / (k + 8)), q = document.createElement('canvas'), x = q.getContext('2d'); q.width = q.height = z * (k + 8); x.fillStyle = '#fff'; x.fillRect(0, 0, q.width, q.height); x.fillStyle = '#0c0d22'; for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (r.isDark(i, j)) x.fillRect((j + 4) * z, (i + 4) * z, z, z); save(q, `kislapp-qr-${e.slug}.png`); };
}
async function save(c, name) { const b = await new Promise(r => c.toBlob(r, 'image/png')), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Saved'); }
async function wipe(e) {
  $('dy').disabled = true; try { const r = await api('k_end_event', {p_org: KEY, p_slug: e.slug}); if (r.error) throw r; $('del').close(); await load(); toast('Event deleted'); } catch (x) { $('del').close(); toast(x.status === 404 ? 'Deleting is not switched on yet. Nothing was deleted.' : 'No connection. Nothing was deleted, try again.'); } $('dy').disabled = false;
}
$('dn').onclick = () => $('del').close();
/* ---------- start ---------- */
const h = readKey(location.hash); if (h) { KEY = byLink = h; history.replaceState(null, '', location.origin + location.pathname); } else KEY = mem.get('kislap.org');
KEY ? load() : locked();
addEventListener('hashchange', () => { const k = readKey(location.hash); if (k) { KEY = byLink = k; later = false; history.replaceState(null, '', location.origin + location.pathname); load(); } });
}
