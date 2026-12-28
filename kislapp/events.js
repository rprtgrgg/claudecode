/* The organizer's page: make an event, get its QR code and links, delete it. Opened with a private link (#o=...). */
{
const $ = i => document.getElementById(i), M = $('main'), HOME = new URL('./', location.href).href.split(/[?#]/)[0] + (/^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? 'index.html' : '');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]), pad = n => String(n).padStart(2, '0');
const day = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }, long = d => d.toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'}), n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
const what = e => [e.photos && n(e.photos, 'photo'), e.messages && n(e.messages, 'video message')].filter(Boolean).join(' and ');
const gone = e => new Date(new Date(e.until) - 864e5).toLocaleDateString('en-US', {month: 'long', day: 'numeric', year: 'numeric'});
const mem = {get: k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} }};
const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>';
let KEY = '', list = [], cur = '', tt;
const readKey = s => (/(?:^|[#&?]o=)([a-f0-9]{40,})/.exec(s.trim()) || [])[1] || '';
const toast = m => { $('toast').textContent = m; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 2800); };
async function api(fn, args) {
  const c = new AbortController, t = setTimeout(() => c.abort(), 25000);
  try { const r = await fetch(`${KAPI}/rest/v1/rpc/${fn}`, {method: 'POST', signal: c.signal, headers: {apikey: KKEY, 'Content-Type': 'application/json'}, body: JSON.stringify(args)}); if (!r.ok) throw Object.assign(new Error(fn + ' ' + r.status), {status: r.status}); return await r.json(); } finally { clearTimeout(t); }
}
const top0 = () => scrollTo(0, 0);
/* ---------- screens ---------- */
function locked(msg) {
  $('who').textContent = ''; M.innerHTML = `<h1>This page is for organizers</h1><p class="soft" style="margin:10px 0 22px;max-width:34em">${esc(msg || 'Open it with your private organizer link. If you have the link, you can also paste it here.')}</p><form id="kf"><label>Organizer link<input id="ki" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="url"></label><div><button class="btn">Open my events</button></div></form>`;
  $('kf').onsubmit = e => { e.preventDefault(); const k = readKey($('ki').value); if (!k) return toast('That link is not complete. Copy it again.'); KEY = k; load(); };
}
function offline() { M.innerHTML = '<h1>No connection</h1><p class="soft" style="margin:10px 0 20px">Your events are safe. Check your internet, then try again.</p><button class="btn" id="re">Try again</button>'; $('re').onclick = () => load(); }
async function load(open) {
  let r; try { r = await api('k_my_events', {p_org: KEY}); } catch (e) { return offline(); }
  if (r.error) { mem.set('kislap.org', ''); return locked('That organizer link does not work. Copy it again and paste it here.'); }
  mem.set('kislap.org', KEY); list = r.events; $('who').textContent = r.name;
  const e = open && list.find(x => x.slug === open); e ? details(e) : events();
}
function events() {
  cur = ''; const today = new Date; today.setHours(0, 0, 0, 0);
  M.innerHTML = `<div class="head"><h1>Your events</h1><button class="btn" id="new">New event</button></div>` + (list.length ? '<div class="list"></div>' : '<div class="empty"><h2>No events yet</h2><p class="soft">Make one and you get its QR code and links right away.</p></div>') + '<div class="end"><button class="btn bad sm" id="out">Forget me on this device</button></div>';
  $('new').onclick = form; $('out').onclick = () => { mem.set('kislap.org', ''); KEY = ''; locked('This device has forgotten your organizer link. Paste it here to open your events again.'); };
  const up = list.filter(e => day(e.date) >= today), past = list.filter(e => day(e.date) < today).reverse(), L = M.querySelector('.list');
  for (const e of [...up, ...past]) { const d = day(e.date), b = document.createElement('button'); b.className = 'ev'; b.innerHTML = `<span class="d" style="color:var(--ink);font-size:13px">${d.toLocaleDateString('en-US', {month: 'short'})}<b>${d.getDate()}</b></span><span><strong style="color:#fff">${esc(e.name)}</strong>${e.photos ? `${n(e.photos, 'photo')} from ${n(e.guests, 'guest')}` : 'No photos yet'}${e.messages ? `, ${n(e.messages, 'video message')}` : ''}. ${e.is_open ? 'Album open.' : 'Album locked.'}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>`; b.onclick = () => details(e); L.append(b); }
  top0();
}
function form() {
  const t = new Date, iso = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; let logo = mem.get('kislap.org.logo');
  M.innerHTML = `<button class="back" id="bk">${BACK}Your events</button><h1>New event</h1><p class="soft" style="margin:8px 0 22px">The host can change all of this later.</p><form id="nf" novalidate autocomplete="off">
<label>Event name<input id="name" maxlength="42" placeholder="Mia\u2019s 18th Birthday" required></label>
<div class="duo"><label>Event date<input id="date" type="date" value="${iso}" min="${iso}" required></label><label>Shots per guest<select id="shots"><option>8</option><option selected>12</option><option>16</option><option>24</option></select></label></div>
<label>Kind of event<select id="kind">${KMusic.kinds()}</select></label>
<div class="lab"><label for="music">Music for the slideshow and video</label><div class="mus"><select id="music">${KMusic.options()}</select><button type="button" class="btn two sm" id="ear">Listen</button></div></div><p id="earp" class="soft" role="status" style="margin:-6px 0 0;font-size:14.5px" hidden></p>
<label>Album opens<select id="open"><option value="next">Host opens it, or 9 AM next day</option><option value="now">Right away</option></select></label>
<div class="duo"><label>Video messages<select id="msg_secs"><option value="0">Off</option><option value="30">Up to 30 seconds</option><option value="60" selected>Up to 1 minute</option><option value="120">Up to 2 minutes</option></select></label><label>Messages are for<input id="msg_for" maxlength="24" placeholder="Celebrant\u2019s name"></label></div>
<label>Your business name, printed on every photo<input id="brand" maxlength="32" value="${esc((mem.get('kislap.org.brand') || '').replace(/\bKislap\b/g, 'Kislapp'))}"></label>
<div class="lab">Your logo (replaces the name)<div class="lgo"><img id="lp" alt="Your logo" hidden><button type="button" class="btn two sm" id="lb">Choose a logo</button><button type="button" class="btn bad sm" id="lx" hidden>Remove logo</button></div><input type="file" id="lf" accept="image/*" hidden></div>
<label>Delete all photos and videos<select id="keep"><option value="7">7 days after the event</option><option value="30" selected>30 days after the event</option><option value="60">60 days after the event</option><option value="90">90 days after the event</option></select><small>Guests see this date. The host can save everything before then.</small></label>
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
  const box = (k, title, text, tag, btn) => `<section class="lk ${k}"><h3>${title}<span class="tag">${tag}</span></h3><p>${text}</p><div class="row">${btn || ''}<button class="btn two sm" data-copy="${k}">Copy link</button><button class="btn two sm" data-share="${k}" hidden>Share</button></div></section>`;
  M.innerHTML = `<button class="back" id="bk">${BACK}Your events</button><h1>${esc(e.name)}</h1><p class="soft" style="margin-top:8px">${long(day(e.date))}. ${e.photos ? `${n(e.photos, 'photo')} from ${n(e.guests, 'guest')}` : 'No photos yet'}${e.messages ? ` and ${n(e.messages, 'video message')}` : ''}.</p>
<div class="sheet"><div class="cd"><canvas id="card" role="img" aria-label="Table card with the QR code"></canvas><button class="btn" id="sc">Save table card</button><button class="btn two" id="sq">Save QR code only</button><p class="soft" style="font-size:14.5px">Print one card for each table. Guests scan it to open the camera.</p></div><div>
${box('host', 'Host', 'Opens the album, changes the settings, removes photos and saves everything. Send it only to the host.', 'Private', `<a class="btn sm" style="display:inline-grid;place-items:center;text-decoration:none" href="${esc(L.host)}" target="_blank" rel="noopener">Open as host</a>`)}
${box('guest', 'Guests', 'The same link as the QR code. Use it for group chats and invitations.', 'For everyone')}
${box('screen', 'Big screen', 'Open it on the laptop connected to the projector or LED wall. It shows the QR code, then plays the photos with music when the host opens the album. Click the screen once when you set it up, so the browser allows sound.', 'For the venue')}
${e.msg_secs ? box('gift', 'Celebrant', `The recap${e.msg_for ? ` for ${esc(e.msg_for)}` : ''}: party photos and video messages mixed together. Send it after the party.`, 'Private') : ''}
</div></div><div class="end"><p class="soft">Everything in this event is deleted on ${gone(e)}. The host can change that date.</p><button class="btn bad sm" id="dl">Delete this event now</button></div>`;
  $('bk').onclick = () => load(); top0();
  M.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { const u = L[b.dataset.copy]; try { await navigator.clipboard.writeText(u); toast('Link copied'); } catch (x) { prompt('Copy this link', u); } });
  if (navigator.share) M.querySelectorAll('[data-share]').forEach(b => { b.hidden = false; b.onclick = () => navigator.share({title: e.name, url: L[b.dataset.share]}).catch(() => {}); });
  $('dl').onclick = () => { $('dp').textContent = `${e.name} closes right away for everyone. ${what(e) ? `This deletes ${what(e)}. ` : ''}This cannot be undone.`; $('dy').onclick = () => wipe(e); $('del').showModal(); };
  /* the card, with the logo when there is one */
  let lg = null; try { const v = await api('k_event', {p_slug: e.slug, p_key: e.host_key}); if (v?.logo) lg = await new Promise(r => { const i = new Image; i.onload = () => r(i); i.onerror = () => r(null); i.src = v.logo; }); } catch (x) {}
  try { await Promise.race([Promise.all(['700 30px Fredoka', '600 30px Figtree', '700 30px Figtree', '800 30px Figtree'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 4000))]); } catch (x) {}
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
const h = readKey(location.hash); if (h) { KEY = h; history.replaceState(null, '', location.pathname); } else KEY = mem.get('kislap.org');
KEY ? load() : locked();
addEventListener('hashchange', () => { const k = readKey(location.hash); if (k) { KEY = k; history.replaceState(null, '', location.pathname); load(); } });
}
