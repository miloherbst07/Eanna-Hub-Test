// Éanna Hub: Watch (new club videos with tappable links) and Support the club (shop, tickets, membership, partner offers).
//  videos/{id}  { title, url, platform, team, sponsor, sponsorUrl, by, created, hidden, taps }   media team, moderators, team coaches
//  offers/{id}  { name, offer, code, url, kind:'club'|'partner', order, created }                committee (events task) and moderators
// Taps are counted (one step at a time, no personal data) so the media team and sponsors can see what gets watched.
(function(){
'use strict';
const PLUG = window.HubPlugins = window.HubPlugins || [];
let H, A;
const SHOP = 'https://eannabasketball.clubzap.com';
const PLAT = { youtube: ['YouTube', '#d6302b', '▶'], instagram: ['Instagram', '#c13584', '◎'], tiktok: ['TikTok', '#111', '♪'], facebook: ['Facebook', '#1b66d8', 'f'], other: ['Video', '#5B4799', '▶'] };
const platOf = u => /youtu\.?be/i.test(u) ? 'youtube' : /instagram\.com/i.test(u) ? 'instagram' : /tiktok\.com/i.test(u) ? 'tiktok' : /facebook\.com|fb\.watch/i.test(u) ? 'facebook' : 'other';
const ytId = u => { const m = String(u).match(/(?:youtu\.be\/|v=|shorts\/|embed\/|live\/)([\w-]{11})/); return m ? m[1] : '' };
const okUrl = u => /^https:\/\/[^\s"'<>]+$/i.test(u || '');
const canPost = team => H.can('postArticles') || H.can('moderate') || (team && H.can('editFixtures', team));
const canOffers = () => H.can('events') || H.can('moderate');
const ago = iso => { const m = (Date.now() - new Date(iso)) / 6e4; return m < 60 ? Math.max(1, Math.round(m)) + 'm' : m < 1440 ? Math.round(m / 60) + 'h' : Math.round(m / 1440) + 'd' };

async function videos(team){
  const all = await H.S.list('videos').catch(() => []);
  return all.filter(v => !v.hidden && (team === undefined || v.team === team || (team === null && !v.team))).sort((a, b) => (b.created || '').localeCompare(a.created || ''));
}

function vcard(v, big){
  const { esc } = H, [pl, col, ic] = PLAT[v.platform] || PLAT.other, id = ytId(v.url);
  const thumb = id ? `<img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="" loading="lazy">` : `<div class="vph" style="background:${col}"><span>${ic}</span></div>`;
  return `<a class="vcard ${big ? 'big' : ''}" href="${esc(safeHref(v.url))}" target="_blank" rel="noopener" data-vid="${esc(v.id)}">
    <div class="vth">${thumb}<span class="vpl" style="background:${col}">${ic} ${pl}</span><span class="vplay">▶</span></div>
    <div class="vtx"><b>${esc(v.title)}</b><div class="sm mut">${v.team ? esc(v.team) + ' · ' : ''}${ago(v.created)} ago${canPost(v.team) ? ` · 👆 ${v.taps || 0} taps` : ''}</div>
    ${v.sponsor ? `<div class="vsp">Presented by <b>${esc(v.sponsor)}</b></div>` : ''}</div></a>`;
}

function tapper(el){
  el.querySelectorAll('[data-vid]').forEach(a => a.addEventListener('click', () => {
    const id = a.dataset.vid; const k = 'eanna-hub-tap-' + id;
    if(sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1');
    H.S.get('videos', id).then(v => v && H.S.update('videos', id, { taps: (v.taps || 0) + 1 })).catch(() => {});
  }));
}

/* ---------- #watch ---------- */
async function viewWatch(filter){
  const { $, esc, setHead } = H;
  setHead('Watch', 'New Éanna videos · YouTube, Instagram, TikTok');
  const list = (await videos()).filter(v => !filter || v.platform === filter);
  $('#view').innerHTML = `<div class="narrow">
    ${canPost() ? `<div class="cd" id="vForm"><div class="lbl">Share a new video</div>
      <label class="fld"><span>Link (YouTube, Instagram, TikTok, Facebook)</span><input id="vU" type="url" placeholder="https://youtube.com/watch?v=…"></label>
      <label class="fld"><span>Title</span><input id="vT" maxlength="90" placeholder="e.g. Highlights: Éanna v Tralee"></label>
      <div class="grid2"><label class="fld"><span>Team (optional)</span><input id="vTm" maxlength="40" placeholder="Leave empty for the whole club"></label><label class="fld"><span>Presented by (sponsor, optional)</span><input id="vS" maxlength="40"></label></div>
      <label class="fld"><span>Sponsor link (optional)</span><input id="vSU" type="url" placeholder="https://…"></label>
      <button class="btn sm" id="vGo">Post video · phones get a notification</button></div>` : ''}
    <div class="seg" style="margin:6px 0 10px" id="vF">${[['', 'All'], ['youtube', 'YouTube'], ['instagram', 'Instagram'], ['tiktok', 'TikTok']].map(([k, l]) => `<button data-f="${k}" class="${(filter || '') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="vgrid">${list.map((v, i) => vcard(v, i === 0)).join('') || '<div class="cd empty"><b>No videos yet</b>New club videos show here as soon as they go up.</div>'}</div>
    <a class="cd row" href="#support" style="text-decoration:none;color:inherit;margin-top:10px"><span class="ball">💜</span><div class="f"><b>Support Éanna</b><div class="sm mut">Shop, tickets, membership and offers from our partners</div></div><span>›</span></a></div>`;
  $('#vF').querySelectorAll('button').forEach(b => b.onclick = () => { location.hash = '#watch' + (b.dataset.f ? '/' + b.dataset.f : '') });
  tapper($('#view'));
  if($('#vGo')) $('#vGo').onclick = async () => {
    const url = $('#vU').value.trim(), title = $('#vT').value.trim(), team = $('#vTm').value.trim(), su = $('#vSU').value.trim();
    if(!okUrl(url)) return H.toast('Paste the full https:// link', 1);
    if(!title) return H.toast('Add a title', 1);
    if(su && !okUrl(su)) return H.toast('Sponsor link must start with https://', 1);
    try { await H.S.add('videos', { title, url, platform: platOf(url), team, sponsor: $('#vS').value.trim(), sponsorUrl: su, by: (A.me && A.me.username) || H.AUTH.name || '', created: A.nowIso(), hidden: false, taps: 0 }); H.toast('Video posted'); viewWatch(filter) }
    catch(e){ H.toast("Couldn't post: " + (e.code || e.message), 1) } };
}

/* ---------- #support ---------- */
const DEFAULT_OFFERS = [
  { id: 'shop', kind: 'club', name: 'Club shop', offer: 'Hoodies, jerseys and gear', url: SHOP, order: 1 },
  { id: 'tickets', kind: 'club', name: 'Game tickets', offer: 'Super League home games', url: SHOP, order: 2 },
  { id: 'member', kind: 'club', name: 'Membership', offer: 'Join or renew for the season', url: SHOP, order: 3 },
  { id: 'sponsor', kind: 'club', name: 'Sponsor the club', offer: 'Signage, kit, videos and game-day packages', url: 'mailto:team@eannabasketball.ie?subject=Sponsoring%20%C3%89anna', order: 4 }];
async function viewSupport(){
  const { $, esc, setHead } = H;
  setHead('Support Éanna', 'Every euro goes back into the club', '#club');
  const saved = await H.S.list('offers').catch(() => []);
  const club = DEFAULT_OFFERS.map(d => saved.find(s => s.id === d.id) || d).sort((a, b) => a.order - b.order);
  const partners = saved.filter(o => o.kind === 'partner').sort((a, b) => (a.order || 9) - (b.order || 9));
  const ic = { shop: '🛍', tickets: '🎟', member: '🏀', sponsor: '🤝' };
  $('#view').innerHTML = `<div class="narrow">
    <div class="cd supp-hero"><div class="lbl" style="color:#fff;opacity:.8">Éanna Basketball Club</div><b>Back your club</b><div class="sm">Buying, joining, coming to games and using our partners' codes all keep Éanna going.</div></div>
    ${club.map(o => `<a class="cd row" href="${esc(safeHref(o.url))}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit"><span class="ball">${ic[o.id] || '💜'}</span><div class="f"><b>${esc(o.name)}</b><div class="sm mut">${esc(o.offer)}</div></div><span>›</span></a>`).join('')}
    <div class="lbl" style="margin:16px 0 6px">Partner offers</div>
    ${partners.map(o => `<div class="cd offer"><div class="row sp"><b>${esc(o.name)}</b>${o.code ? `<button class="code" data-code="${esc(o.code)}">${esc(o.code)}</button>` : ''}</div><div class="sm">${esc(o.offer)}</div>${o.url ? `<a class="btn g sm" href="${esc(safeHref(o.url))}" target="_blank" rel="noopener" style="margin-top:8px">Get the offer</a>` : ''}${canOffers() ? ` <button class="btn g sm" data-del="${esc(o.id)}" style="margin-top:8px">Remove</button>` : ''}</div>`).join('') || '<div class="cd empty sm">Partner offers and discount codes appear here.</div>'}
    ${canOffers() ? `<div class="cd" style="display:grid;gap:8px"><div class="lbl">Add a partner offer</div>
      <div class="grid2"><label class="fld"><span>Partner</span><input id="oN" maxlength="40"></label><label class="fld"><span>Code (optional)</span><input id="oC" maxlength="20"></label></div>
      <label class="fld"><span>Offer</span><input id="oO" maxlength="100" placeholder="e.g. 10% off for Éanna members"></label>
      <label class="fld"><span>Link (optional)</span><input id="oU" type="url"></label><button class="btn sm" id="oGo" style="justify-self:start">Add offer</button>
      <details class="sm"><summary>Change the club links (shop, tickets, membership, sponsor)</summary>${club.map(o => `<label class="fld" style="margin-top:6px"><span>${esc(o.name)}</span><input data-cl="${o.id}" value="${esc(o.url)}"></label>`).join('')}<button class="btn g sm" id="clGo" style="margin-top:6px">Save links</button></details></div>` : ''}
  </div>`;
  $('#view').querySelectorAll('[data-code]').forEach(b => b.onclick = () => { navigator.clipboard && navigator.clipboard.writeText(b.dataset.code); H.toast('Code copied: ' + b.dataset.code) });
  $('#view').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { await H.S.del('offers', b.dataset.del).catch(e => H.toast(e.message, 1)); viewSupport() });
  if($('#oGo')) $('#oGo').onclick = async () => {
    const name = $('#oN').value.trim(), offer = $('#oO').value.trim(), url = $('#oU').value.trim();
    if(!name || !offer) return H.toast('Add the partner and the offer', 1);
    if(url && !okUrl(url)) return H.toast('Link must start with https://', 1);
    await H.S.add('offers', { kind: 'partner', name, offer, code: $('#oC').value.trim(), url, order: 9, created: A.nowIso() }).catch(e => H.toast(e.message, 1)); viewSupport() };
  if($('#clGo')) $('#clGo').onclick = async () => {
    for(const i of $('#view').querySelectorAll('[data-cl]')){ const d = DEFAULT_OFFERS.find(x => x.id === i.dataset.cl); const u = i.value.trim();
      if(!okUrl(u) && !/^mailto:/.test(u)) return H.toast(d.name + ': link must start with https://', 1);
      await H.S.set('offers', d.id, { ...d, url: u, created: A.nowIso() }).catch(e => H.toast(e.message, 1)) }
    H.toast('Links saved'); viewSupport() };
}

/* ---------- on home and team pages ---------- */
async function strip(team){
  const view = H.$('#view'); if(!view) return;
  const vs = (await videos(team)).slice(0, 3); if(!vs.length) return;
  const html = `<div class="cd" id="vStrip"><div class="row sp"><div class="lbl">${team ? 'Team videos' : 'New videos'}</div><a class="sm" href="#watch">All videos ›</a></div><div class="vrow">${vs.map(v => vcard(v)).join('')}</div></div>`;
  const first = view.querySelector('.split > div') || view.querySelector('.wood') || view.firstElementChild;
  if(!first || view.querySelector('#vStrip')) return;
  if(first.matches('.split > div')) first.insertAdjacentHTML('afterbegin', html); else first.insertAdjacentHTML('afterend', html);
  tapper(view.querySelector('#vStrip'));
}

PLUG.push({
  routes: ['watch', 'support'], tab: 'club',
  async start(){
    H = window.Hub; A = window.HubAccounts;
    H.V.watch = f => viewWatch(f);
    H.V.support = () => viewSupport();
    const home = H.V.home; H.V.home = () => { home(); strip(undefined).catch(e => console.warn('videos', e)) };
    const team = H.V.team; H.V.team = name => { team(name); strip(name).catch(() => {}) };
    const club = H.V.club; H.V.club = (...a) => Promise.resolve(club(...a)).then(() => {
      const v = H.$('#view'); if(!v || v.querySelector('#wsRow')) return;
      v.insertAdjacentHTML('afterbegin', `<div class="row" id="wsRow" style="gap:8px;margin-bottom:10px"><a class="btn sm" href="#watch">▶ Watch new videos</a><a class="btn or sm" href="#support">💜 Support Éanna</a></div>`) });
  }
});
window.HubWatch = { platOf, ytId };
})();
