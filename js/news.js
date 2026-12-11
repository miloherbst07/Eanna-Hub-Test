// Éanna Hub: team & club news. Posts are checked by a moderator first (people with "Post articles" skip it).
// Replies are the 4 reactions plus set phrases that moderators edit. No free-text comments, no photos of under-18s.
//
//  posts/{id}       { feed:'Whole club'|team, tag, text, authorUid, author, authorRole, cover, photos:n, membersOnly, status:'pending'|'live'|'hidden', created, approvedBy }
//  postPhotos/{id}  { post, i, data }          id = postId_i
//  reacts/{post_uid}{ post, uid, r }           one reaction per person per post
//  replies/{id}     { post, uid, username, text }   text is one of the set phrases
//  settings/phrases { list:[...] }
//  reports/{id}     { kind, target, post, uid, username, reason, created, status }
(function(){
'use strict';
const PLUG = window.HubPlugins = window.HubPlugins || [];
const SEC = window.HubSections = window.HubSections || {};
const MODQ = window.HubModQueue = window.HubModQueue || [];
let H, A;
const RX = ['👏','🎉','🏀','🔥'];
const TAGS = ['Announcement','Achievement','Birthday','Milestone','Win','Welcome','Photos'];
const DEFAULT_PHRASES = ['Congrats! 🎉','Well deserved 👏','Happy birthday! 🎂','So proud of you 💜','Great win! 🏀','Brilliant work 🔥','Welcome to Éanna! 👋','Best of luck! 🍀','Massive effort 💪','Up Éanna! 🧡'];
let PHRASES = null;
const ago = iso => { const m = (Date.now() - new Date(iso)) / 60000; return m < 1 ? 'just now' : m < 60 ? `${Math.floor(m)}m` : m < 1440 ? `${Math.floor(m/60)}h` : m < 10080 ? `${Math.floor(m/1440)}d` : new Date(iso).toLocaleDateString('en-IE', { day:'numeric', month:'short' }) };
const chunk = (a, n) => { const o = []; for(let i = 0; i < a.length; i += n) o.push(a.slice(i, i+n)); return o };
async function inList(col, field, ids){ let out = []; for(const c of chunk(ids, 10)) out = out.concat(await H.S.list(col, [[field, 'in', c]]).catch(() => [])); return out }
async function phrases(){ if(PHRASES) return PHRASES; const d = await H.S.get('settings', 'phrases').catch(() => null); PHRASES = d && d.list && d.list.length ? d.list : DEFAULT_PHRASES; return PHRASES }
const canPostArticles = () => H.can('postArticles');
const myUid = () => H.AUTH.uid;

/* ---------- feed ---------- */
async function loadFeed(){
  const S = H.S, signed = !!H.AUTH.email;
  const pub = [['status', '==', 'live'], ['membersOnly', '==', false]];
  // Signed in but not (yet) let in, e.g. waiting for a parent or muted: fall back to the public posts
  let posts = await (signed ? S.list('posts', [['status', '==', 'live']]).catch(() => S.list('posts', pub)) : S.list('posts', pub)).catch(e => { console.warn('posts', e); return [] });
  if(signed && myUid()){ const mine = await S.list('posts', [['authorUid', '==', myUid()]]).catch(() => []); mine.filter(p => p.status === 'pending').forEach(p => posts.push(p)) }
  posts.sort((a,b) => (b.created||'').localeCompare(a.created||''));
  return posts.slice(0, 40);
}
function postCard(p, rx, reps, full){
  const { esc } = H;
  const mine = rx.filter(r => r.uid === myUid()).map(r => r.r);
  const count = e => rx.filter(r => r.r === e).length;
  const pend = p.status === 'pending';
  return `<article class="cd post" data-id="${esc(p.id)}" style="display:grid;gap:8px${pend?';border-style:dashed':''}">
    <div class="row" style="gap:9px"><span class="ava" style="width:34px;height:34px;font-size:12px">${esc(A.initials(p.author))}</span><div class="f"><b>${esc(p.author)}</b> ${p.authorRole ? `<span class="pill p-nv">${esc(p.authorRole)}</span>` : ''}<div class="sm mut">${esc(p.feed)} · ${ago(p.created)}${p.membersOnly ? ' · members only' : ''}</div></div>${pend ? '<span class="pill p-warn">Waiting for a moderator</span>' : `<span class="pill p-pu">${esc(p.tag||'News')}</span>`}</div>
    <div style="white-space:pre-wrap">${esc(p.text)}</div>
    ${p.cover ? `<a href="#post/${encodeURIComponent(p.id)}" class="ncover"><img src="${safeSrc(p.cover)}" alt="Photo from the post" loading="lazy">${p.photos > 1 ? `<span>+${p.photos - 1} more</span>` : ''}</a>` : ''}
    ${full ? '<div class="ngal" id="nGal"></div>' : ''}
    ${pend ? '' : `<div class="row wrap" style="gap:6px">${RX.map(e => `<button class="rxb ${mine.includes(e)?'on':''}" data-rx="${e}" aria-label="React ${e}">${e} <b>${count(e) || ''}</b></button>`).join('')}<span class="f"></span><button class="sm mut" data-report="post" style="text-decoration:underline">Report</button></div>
    <div class="phsent">${reps.map(r => `<span class="phs ${r.uid === myUid() ? 'me' : ''}"><b>${esc(r.username)}</b> ${esc(r.text)}</span>`).join('')}</div>
    <div class="phr"><button class="phbtn" data-ph>💬 Send a phrase</button><div class="phlist" hidden></div></div>`}
  </article>`;
}
async function renderFeed(el, filter){
  const { esc, $ } = H;
  el.innerHTML = '<div class="empty"><b>Loading news…</b></div>';
  let posts = await loadFeed();
  const ME = A.me;
  if(filter === 'teams'){ const t = ME ? ME.teams || [] : []; posts = posts.filter(p => p.feed === 'Whole club' || t.includes(p.feed)) }
  if(filter === 'photos') posts = posts.filter(p => p.photos);
  const ids = posts.map(p => p.id);
  const [rx, reps] = await Promise.all([inList('reacts', 'post', ids), inList('replies', 'post', ids)]);
  const canWrite = A.canTalk() && ME && ME.kind === 'member';
  el.innerHTML = `
    <div class="seg" data-nf>${[['all','Club'],['teams','My teams'],['photos','Photos']].map(([v,l]) => `<button data-v="${v}" class="${(filter||'all')===v?'on':''}">${l}</button>`).join('')}</div>
    ${canWrite ? `<a class="btn or block" href="#club/news/new" style="margin:10px 0">＋ Post team news</a>` : !H.AUTH.email ? `<a class="cd row" href="#join" style="text-decoration:none;color:inherit;margin:10px 0"><span class="ball">＋</span><div class="f"><b>Join the hub to react and post</b><div class="sm mut">Team news is checked by a moderator before it goes up.</div></div></a>` : ''}
    <div class="feedcol">${posts.length ? posts.map(p => postCard(p, rx.filter(r => r.post === p.id), reps.filter(r => r.post === p.id))).join('') : '<div class="cd empty"><b>No news yet</b>Birthdays, exams, milestones and wins from every team will show here.</div>'}</div>`;
  el.querySelectorAll('[data-nf] button').forEach(b => b.onclick = () => renderFeed(el, b.dataset.v));
  wirePosts(el, () => renderFeed(el, filter));
}
function wirePosts(el, redraw){
  el.querySelectorAll('.post').forEach(card => card.addEventListener('click', async e => {
    const id = card.dataset.id, S = H.S;
    const needAcct = () => { if(!H.AUTH.email){ location.hash = '#join'; return true } if(!A.canTalk()){ H.toast(A.state === 'waiting' ? 'Your parent needs to approve your account first' : "Your account can't react right now", 1); return true } return false };
    const rb = e.target.closest('[data-rx]');
    if(rb){ if(needAcct()) return; const key = `${id}_${myUid()}`; const cur = await S.get('reacts', key).catch(() => null);
      try { if(cur && cur.r === rb.dataset.rx) await S.del('reacts', key); else await S.set('reacts', key, { post: id, uid: myUid(), r: rb.dataset.rx }) } catch(err){ return H.toast("Couldn't react: " + (err.code||err.message), 1) }
      return redraw() }
    if(e.target.closest('[data-ph]')){ if(needAcct()) return; const l = card.querySelector('.phlist'); l.hidden = !l.hidden; if(!l.hidden) l.innerHTML = (await phrases()).map((t,i) => `<button data-pi="${i}">${H.esc(t)}</button>`).join(''); return }
    const pb = e.target.closest('[data-pi]');
    if(pb){ const t = (await phrases())[+pb.dataset.pi]; try { await S.add('replies', { post: id, uid: myUid(), username: A.me.username, text: t, created: A.nowIso() }); H.toast('Sent') } catch(err){ H.toast("Couldn't send: " + (err.code||err.message), 1) } return redraw() }
    const rp = e.target.closest('[data-report]');
    if(rp){ if(!H.AUTH.email){ location.hash = '#join'; return } const why = prompt('What is wrong with this post? (a moderator will look at it)'); if(!why) return;
      await S.add('reports', { kind: 'post', target: id, post: id, uid: myUid(), username: (A.me && A.me.username) || H.AUTH.email, reason: why.slice(0, 300), status: 'open', created: A.nowIso() }).catch(() => {}); H.toast('Thanks. A moderator will look at it.') }
  }));
}
SEC.news = async (el, arg) => { if(arg === 'new') return composer(el); return renderFeed(el, 'all') };

/* ---------- one post with all its photos ---------- */
async function viewPost(id){
  const { $, setHead } = H;
  setHead('News', 'Éanna Hub', '#club/news');
  const p = await H.S.get('posts', id).catch(() => null);
  if(!p){ $('#view').innerHTML = '<div class="empty"><b>Post not found</b>It may have been removed.</div>'; return }
  const [rx, reps] = await Promise.all([H.S.list('reacts', [['post','==',id]]).catch(() => []), H.S.list('replies', [['post','==',id]]).catch(() => [])]);
  $('#view').innerHTML = `<div class="narrow">${postCard({ ...p, cover: '' }, rx, reps, true)}</div>`;
  const ph = await H.S.list('postPhotos', [['post','==',id]]).catch(() => []);
  ph.sort((a,b) => a.i - b.i);
  $('#nGal').innerHTML = ph.map(x => `<img src="${safeSrc(x.data)}" alt="" loading="lazy">`).join('');
  wirePosts($('#view'), () => viewPost(id));
}

/* ---------- write a post ---------- */
async function composer(el){
  const { esc, $, $$ } = H;
  const ME = A.me;
  if(!ME || !A.canTalk()){ el.innerHTML = '<div class="cd empty"><b>Join the hub to post</b>Members with an active account can post team news.</div>'; return }
  const feeds = ['Whole club', ...(canPostArticles() || H.can('moderate') ? H.allTeams() : (ME.teams || []))];
  const ph = await phrases();
  let photos = [];
  el.innerHTML = `<div class="narrow"><div class="cd" style="display:grid;gap:10px">
    <label class="fld"><span>Post to</span><select id="nFeed">${feeds.map(f => `<option>${esc(f)}</option>`).join('')}</select></label>
    ${(ME.teams||[]).length || canPostArticles() ? '' : '<div class="sm mut">Your teams show here once a moderator confirms them.</div>'}
    <div><div class="lbl">What's it about?</div><div class="chips" id="nTag">${TAGS.map((t,i) => `<button type="button" data-v="${esc(t)}" class="${i===1?'on':''}">${esc(t)}</button>`).join('')}</div></div>
    <div><div class="lbl">Quick phrases · tap to add</div><div class="chips" id="nPh">${ph.map((t,i) => `<button type="button" data-i="${i}">${esc(t)}</button>`).join('')}</div></div>
    <label class="fld"><span>Your post (positive news only)</span><textarea id="nText" rows="5" maxlength="800" placeholder="Huge congrats to…"></textarea></label>
    <div><div class="lbl">Photos (up to 10)</div><div class="ngal sm" id="nPrev"></div><label class="btn g sm" style="cursor:pointer;margin-top:6px">＋ Add photos<input type="file" id="nFiles" accept="image/*" multiple hidden></label></div>
    <div class="trow" id="nU18" hidden><span><b>No under-18s in these photos</b><br><span class="sm mut">The hub doesn't show photos of children.</span></span><button class="tog" data-t="u18" aria-label="No under-18s in these photos"></button></div>
    <div class="trow"><span>Members only (hide from the public)</span><button class="tog" data-t="mo" aria-label="Members only"></button></div>
    <div class="banner b-pu">${canPostArticles() ? 'You can post straight away.' : 'A moderator checks every post before it goes up, usually within a day.'}</div>
    <button class="btn or block" id="nSend">${canPostArticles() ? 'Post now' : 'Send for approval'}</button>
  </div></div>`;
  $('#nTag').onclick = e => { const b = e.target.closest('button'); if(!b) return; $$('#nTag button').forEach(x => x.classList.toggle('on', x === b)) };
  $('#nPh').onclick = e => { const b = e.target.closest('button'); if(!b) return; const ta = $('#nText'); ta.value = (ta.value.trim() ? ta.value.trim() + ' ' : '') + ph[+b.dataset.i] };
  el.querySelectorAll('.tog').forEach(t => t.onclick = () => t.classList.toggle('on'));
  const drawPrev = () => { $('#nPrev').innerHTML = photos.map((d,i) => `<span class="nthumb"><img src="${safeSrc(d)}" alt=""><button data-del="${i}" aria-label="Remove photo">✕</button></span>`).join(''); $('#nU18').hidden = !photos.length };
  $('#nPrev').onclick = e => { const b = e.target.closest('[data-del]'); if(b){ photos.splice(+b.dataset.del, 1); drawPrev() } };
  $('#nFiles').onchange = async e => { for(const f of [...e.target.files]){ if(photos.length >= 10){ H.toast('Up to 10 photos', 1); break } try { photos.push(await H.shrinkImage(f, 1600, .72)) } catch(err){ H.toast("Couldn't read a photo", 1) } } e.target.value = ''; drawPrev() };
  $('#nSend').onclick = async () => {
    const text = $('#nText').value.trim();
    if(window.rude(text)) return H.toast("Let's keep it friendly. Please reword that.", 1);
    if(text.length < 3) return H.toast('Write your post first', 1);
    if(photos.length && !el.querySelector('[data-t="u18"]').classList.contains('on')) return H.toast('Confirm there are no under-18s in the photos', 1);
    const btn = $('#nSend'); btn.disabled = true; btn.textContent = 'Sending…';
    try {
      const cover = photos.length ? await smaller(photos[0]) : '';
      const live = canPostArticles();
      const id = await H.S.add('posts', { feed: $('#nFeed').value, tag: ($('#nTag button.on') || {}).dataset?.v || 'News', text, authorUid: myUid(), author: ME.username, authorRole: ME.kind === 'supporter' ? 'Supporter' : (ME.role || ''), cover, photos: photos.length, membersOnly: el.querySelector('[data-t="mo"]').classList.contains('on'), status: live ? 'live' : 'pending', created: A.nowIso() });
      for(let i = 0; i < photos.length; i++) await H.S.set('postPhotos', `${id}_${i}`, { post: id, i, data: photos[i] });
      H.toast(live ? 'Posted' : 'Sent. A moderator will check it.'); location.hash = '#club/news';
    } catch(err){ console.error(err); btn.disabled = false; btn.textContent = 'Try again'; H.toast("Couldn't post: " + (err.code||err.message), 1) }
  };
}
// a small version of the first photo for the feed
function smaller(data){ return new Promise(res => { const im = new Image(); im.onload = () => { const s = Math.min(1, 640 / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = im.width*s; c.height = im.height*s; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', .7)) }; im.onerror = () => res(''); im.src = data }) }

/* ---------- moderation: posts waiting, reports, phrases ---------- */
MODQ.push({
  task: 'moderate', label: 'News',
  async load(){
    const S = H.S;
    const [pend, reps] = await Promise.all([S.list('posts', [['status','==','pending']]).catch(() => []), S.list('reports', [['status','==','open']]).catch(() => [])]);
    const items = pend.map(p => ({ id: 'p' + p.id, kind: 'Post', cls: 'post', title: (p.text||'').slice(0, 70), who: `${p.author} · ${p.feed}${p.photos ? ` · ${p.photos} photo${p.photos>1?'s':''}` : ''}${p.membersOnly ? ' · members only' : ''}`, body: p.text, img: p.cover, created: p.created,
      actions: [['Approve', async () => { await S.update('posts', p.id, { status:'live', approvedBy: H.AUTH.name || H.AUTH.email }); await A.logMod('Post approved', p.author, p.text.slice(0,60)); await notify(p.authorUid, 'Your post is live', '#post/' + p.id) }],
                ['Hide', async () => { await S.update('posts', p.id, { status:'hidden' }); await A.logMod('Post hidden', p.author, p.text.slice(0,60)); await notify(p.authorUid, "Your post wasn't approved. A moderator can tell you why.", '#club/news') }],
                ['Delete', async () => { await deletePost(p); await A.logMod('Post deleted', p.author, p.text.slice(0,60)) }, 'r']] }));
    for(const r of reps.filter(r => r.kind === 'post' || r.kind === 'reply')){
      const p = await S.get('posts', r.post).catch(() => null);
      items.push({ id: 'r' + r.id, kind: 'Reported', cls: 'report', title: p ? (p.text||'').slice(0, 70) : '(post already removed)', who: `Reported by ${r.username} · "${r.reason}"`, body: p ? p.text : '', created: r.created,
        actions: [['Keep it', async () => { await S.update('reports', r.id, { status:'closed' }); await A.logMod('Report closed', r.username, 'post kept') }],
                  ['Hide post', async () => { if(p) await S.update('posts', p.id, { status:'hidden' }); await S.update('reports', r.id, { status:'closed' }); await A.logMod('Post hidden after report', p ? p.author : '', r.reason) }, 'r']] });
    }
    return items;
  },
  async tools(el){
    const list = [...await phrases()];
    const draw = () => { el.innerHTML = `<div class="lbl">Set phrases · ${list.length} of 10</div><p class="sm mut" style="margin:4px 0 8px">People reply to news with these, so every reply stays positive.</p>
      ${list.map((t,i) => `<div class="row" style="gap:6px;margin-bottom:5px"><input class="phin" data-i="${i}" value="${H.esc(t)}" maxlength="40" style="flex:1;min-width:0;border:1px solid var(--line);border-radius:9px;padding:7px 9px;font:inherit"><button class="btn g sm" data-d="${i}" aria-label="Remove">✕</button></div>`).join('')}
      <div class="row" style="gap:6px;margin-top:6px"><button class="btn g sm" id="phAdd" ${list.length>=10?'disabled':''}>＋ Add a phrase</button><button class="btn sm" id="phSave">Save phrases</button></div>`;
      el.querySelectorAll('.phin').forEach(x => x.oninput = () => { list[+x.dataset.i] = x.value });
      el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { list.splice(+b.dataset.d, 1); draw() });
      el.querySelector('#phAdd').onclick = () => { list.push(''); draw(); const ins = el.querySelectorAll('.phin'); ins[ins.length-1].focus() };
      el.querySelector('#phSave').onclick = async () => { const clean = list.map(t => t.trim()).filter(Boolean).slice(0, 10); try { await H.S.set('settings', 'phrases', { list: clean }); PHRASES = clean; await A.logMod('Phrases changed', '', clean.join(' · ')); H.toast('Saved. Everyone sees the new phrases.') } catch(e){ H.toast("Couldn't save: " + (e.code||e.message), 1) } };
    };
    draw();
  }
});
async function deletePost(p){
  const S = H.S;
  for(let i = 0; i < (p.photos||0); i++) await S.del('postPhotos', `${p.id}_${i}`).catch(() => {});
  for(const x of await S.list('reacts', [['post','==',p.id]]).catch(() => [])) await S.del('reacts', x.id).catch(() => {});
  for(const x of await S.list('replies', [['post','==',p.id]]).catch(() => [])) await S.del('replies', x.id).catch(() => {});
  await S.del('posts', p.id);
}
async function notify(uid, text, link){ if(!uid) return; try { await H.S.add('notes', { to: uid, text, link, at: A.nowIso(), read: false, pushed: false }) } catch(e){} }
window.HubNotify = notify;

PLUG.push({
  routes: ['post'], tab: 'club',
  async start(){ H = window.Hub; A = window.HubAccounts; H.V.post = id => viewPost(decodeURIComponent(id || '')) }
});
})();
