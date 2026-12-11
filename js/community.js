// Éanna Hub: community feed (questions, club articles, tech updates, polls), answers on two boards
// (adults / under-18), Ask the moderators, and the Moderation tab that gathers everything waiting.
//
//  cposts/{id}   { type:'question'|'article'|'update'|'poll', board:'both'|'adults'|'u18', title, body, options:[], cover, pinned, authorUid, author, created }
//  answers/{id}  { cpost, board:'adults'|'u18', uid, username, badge, text, status:'pending'|'live'|'hidden', created }
//  votes/{cpost_uid} { cpost, uid, opt }
//  inbox/{id}    { uid, username, type, text, device, status:'sent'|'answered', reply, repliedBy, created }
//  notes/{id}    { to, text, link, at, read }      in-hub notifications
(function(){
'use strict';
const PLUG = window.HubPlugins = window.HubPlugins || [];
const SEC = window.HubSections = window.HubSections || {};
const MODQ = window.HubModQueue = window.HubModQueue || [];
let H, A;
const TYPES = { question: ['Question','p-pu'], article: ['Club news','p-or'], update: ['Tech update','p-nv'], poll: ['Poll','p-pu'] };
const ago = iso => { const m = (Date.now() - new Date(iso)) / 60000; return m < 1 ? 'just now' : m < 60 ? `${Math.floor(m)}m` : m < 1440 ? `${Math.floor(m/60)}h` : m < 10080 ? `${Math.floor(m/1440)}d` : new Date(iso).toLocaleDateString('en-IE', { day:'numeric', month:'short' }) };
const dublinHour = () => +new Intl.DateTimeFormat('en-IE', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Dublin' }).format(new Date());
const u18Open = () => { const h = dublinHour(); return h >= 8 && h < 22 };
const myBoard = () => A.isU18() ? 'u18' : 'adults';
const seesPost = p => p.board === 'both' || p.board === myBoard() || H.can('moderate');
const notify = (to, text, link) => window.HubNotify ? window.HubNotify(to, text, link) : null;
const badgeOf = me => me.kind === 'supporter' ? 'Supporter' : [me.role, (me.teams||[])[0]].filter(Boolean).join(' · ');

/* ---------- feed ---------- */
SEC.community = async (el, arg) => {
  if(arg === 'new') return composer(el);
  const { esc } = H;
  if(!H.AUTH.email || (!A.me && !H.AUTH.admin)){
    el.innerHTML = `<div class="cd" style="text-align:center;padding:22px 14px"><div class="h2">The Éanna community</div><p class="mut">Questions from the club, news articles, tech updates and polls. Join the hub to take part. Supporters (18+) are welcome.</p><a class="btn block" href="#join">Join the hub</a></div>`;
    return;
  }
  el.innerHTML = '<div class="empty"><b>Loading…</b></div>';
  const posts = (await H.S.list('cposts').catch(e => { console.warn(e); return [] })).filter(seesPost).sort((a,b) => (b.pinned?1:0)-(a.pinned?1:0) || (b.created||'').localeCompare(a.created||''));
  const filt = H.lsGet('eanna-hub-cf', 'all');
  const shown = posts.filter(p => filt === 'all' || p.type === filt);
  const ids = shown.map(p => p.id);
  const ans = (await H.S.list('answers', H.can('moderate') ? [['status','==','live']] : [['status','==','live'], ['board','==',myBoard()]]).catch(() => [])).filter(a => ids.includes(a.cpost) && (a.board === myBoard() || H.can('moderate')));
  el.innerHTML = `
    <div class="seg" id="cfSeg">${[['all','All'],['question','Questions'],['article','News'],['update','Updates'],['poll','Polls']].map(([v,l]) => `<button data-v="${v}" class="${filt===v?'on':''}">${l}</button>`).join('')}</div>
    <a class="cd row askcard" href="#ask" style="text-decoration:none;color:inherit;margin:10px 0"><span class="askic">?</span><div class="f"><b>Ask the moderators</b><div class="sm mut">A question, a tech problem or an idea. Only moderators see it.</div></div><span class="mut">›</span></a>
    ${H.can('postArticles') ? '<a class="btn or block" href="#club/community/new" style="margin-bottom:10px">＋ New question, article, update or poll</a>' : ''}
    ${A.isU18() ? `<div class="banner b-pu" style="margin-bottom:10px">You're on the under-18 board. Answers are checked before they appear${u18Open() ? '' : '. It\'s open 8am–10pm'}.</div>` : ''}
    <div class="feedcol">${shown.length ? shown.map(p => cCard(p, ans.filter(a => a.cpost === p.id).length)).join('') : '<div class="cd empty"><b>Nothing here yet</b>New questions, news and polls from the club will show here.</div>'}</div>`;
  el.querySelectorAll('#cfSeg button').forEach(b => b.onclick = () => { H.lsSet('eanna-hub-cf', b.dataset.v); SEC.community(el) });
};
function cCard(p, nAns){
  const { esc } = H; const t = TYPES[p.type] || TYPES.question;
  if(p.type === 'question' && p.pinned) return `<a class="cd qhero" href="#q/${encodeURIComponent(p.id)}"><div class="row sp"><span class="lbl">Question · pinned</span><span class="lbl">${ago(p.created)}</span></div><div class="h">${esc(p.title)}</div><div class="sm" style="opacity:.85">${nAns} answer${nAns===1?'':'s'} · Asked by ${esc(p.author)}</div></a>`;
  return `<a class="cd" href="#q/${encodeURIComponent(p.id)}" style="display:grid;gap:6px;text-decoration:none;color:inherit">
    ${p.cover ? `<img src="${safeSrc(p.cover)}" alt="" loading="lazy" style="width:100%;max-height:220px;object-fit:cover;border-radius:12px">` : ''}
    <div class="row" style="gap:6px"><span class="pill ${t[1]}">${t[0]}</span><span class="sm mut f">${esc(p.author)} · ${ago(p.created)}</span>${p.pinned ? '<span class="pill p-gr">Pinned</span>' : ''}</div>
    <b style="font-family:var(--display);font-size:16px">${esc(p.title)}</b>
    ${p.body && p.type !== 'question' ? `<div class="sm mut" style="display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-wrap">${esc(p.body)}</div>` : ''}
    <div class="sm" style="color:var(--purple);font-weight:700">${p.type === 'question' ? `${nAns} answer${nAns===1?'':'s'} · Answer ›` : p.type === 'poll' ? 'Vote ›' : 'Read more ›'}</div></a>`;
}

/* ---------- one question / article / update / poll ---------- */
async function viewQ(id){
  const { esc, $, setHead } = H, S = H.S;
  setHead('Community', 'Éanna Hub', '#club/community');
  if(!H.AUTH.email || (!A.me && !H.AUTH.admin)){ location.hash = '#join'; return }
  const p = await S.get('cposts', id).catch(() => null);
  if(!p || !seesPost(p)){ $('#view').innerHTML = '<div class="empty"><b>Not found</b>It may have been removed.</div>'; return }
  const t = TYPES[p.type] || TYPES.question;
  let body = `<div class="cd" style="display:grid;gap:8px">${p.cover ? `<img src="${safeSrc(p.cover)}" alt="" style="width:100%;border-radius:12px">` : ''}<div class="row" style="gap:6px"><span class="pill ${t[1]}">${t[0]}</span><span class="sm mut">${esc(p.author)} · ${ago(p.created)}</span></div><div class="h2" style="margin:0">${esc(p.title)}</div>${p.body ? `<div style="white-space:pre-wrap">${esc(p.body)}</div>` : ''}</div>`;
  if(p.type === 'poll'){
    const votes = await S.list('votes', [['cpost','==',id]]).catch(() => []);
    const mine = votes.find(v => v.uid === H.AUTH.uid);
    const tot = votes.length;
    body += `<div class="cd" id="poll">${(p.options||[]).map((o,i) => { const n = votes.filter(v => v.opt === i).length, pc = tot ? Math.round(n/tot*100) : 0;
      return `<button class="pollopt ${mine && mine.opt === i ? 'me' : ''}" data-o="${i}"><i style="width:${mine ? pc : 0}%"></i><span>${mine && mine.opt === i ? '✓ ' : ''}${esc(o)}</span><span>${mine ? pc + '%' : ''}</span></button>` }).join('')}<div class="sm mut" style="margin-top:6px">${tot} vote${tot===1?'':'s'}${mine ? ' · tap another option to change your vote' : ' · tap to vote'}</div></div>`;
  }
  if(p.type === 'question'){
    // non-moderators may only read live answers and their own
    const all = H.can('moderate') ? await S.list('answers', [['cpost','==',id]]).catch(() => [])
      : [...await S.list('answers', [['cpost','==',id], ['status','==','live'], ['board','==',myBoard()]]).catch(() => []), ...(A.me ? await S.list('answers', [['cpost','==',id], ['uid','==',H.AUTH.uid]]).catch(() => []) : [])].filter((x,i,arr) => arr.findIndex(y => y.id === x.id) === i);
    const live = all.filter(a => a.status === 'live' && (a.board === myBoard() || H.can('moderate')));
    const mineP = all.filter(a => a.uid === H.AUTH.uid && a.status === 'pending');
    const rx = await S.list('reacts', [['post','in', live.slice(0, 29).map(a => 'a_' + a.id).concat(['-'])]]).catch(() => []);
    const canAns = A.canTalk() && (!A.isU18() || u18Open());
    body += `<div class="cd" style="display:grid;gap:8px"><div class="lbl">${A.isU18() ? 'Under-18 board' : 'Answers'}</div>
      ${canAns ? `<label class="fld"><span>Your answer</span><textarea id="qAns" rows="3" maxlength="500" placeholder="Write an answer…"></textarea></label><button class="btn sm" id="qSend" style="justify-self:start">Post answer</button>${A.isU18() || !(A.me.trusted) ? '<div class="sm mut">A moderator checks your answer before it appears.</div>' : ''}`
        : `<div class="banner b-pu">${!A.me ? 'Make a profile in <a href="#join">Join the hub</a> to answer.' : !A.canTalk() ? (A.state === 'waiting' ? 'Your parent needs to approve your account before you can answer.' : "Your account can't answer right now.") : 'The under-18 board is open 8am–10pm.'}</div>`}
      ${mineP.map(a => `<div class="cd" style="border-style:dashed"><div class="row"><b class="f">you</b><span class="pill p-warn">Waiting for a moderator</span></div><div style="white-space:pre-wrap">${esc(a.text)}</div></div>`).join('')}
      ${live.sort((a,b) => (b.top?1:0)-(a.top?1:0) || (a.created||'').localeCompare(b.created||'')).map(a => { const n = rx.filter(r => r.post === 'a_' + a.id).length, me = rx.some(r => r.post === 'a_' + a.id && r.uid === H.AUTH.uid);
        return `<div class="cd ans" data-a="${esc(a.id)}" style="display:grid;gap:5px"><div class="row" style="gap:8px"><span class="ava" style="width:28px;height:28px;font-size:10px">${esc(A.initials(a.username))}</span><div class="f"><b>${esc(a.username)}</b> ${a.badge ? `<span class="pill p-nv">${esc(a.badge)}</span>` : ''}</div>${a.top ? '<span class="pill p-or">Top answer</span>' : ''}</div><div style="white-space:pre-wrap">${esc(a.text)}</div><div class="row" style="gap:8px"><button class="rxb ${me?'on':''}" data-clap>👏 <b>${n||''}</b></button><span class="f"></span><button class="sm mut" data-rep style="text-decoration:underline">Report</button></div></div>` }).join('') || '<div class="sm mut">No answers yet. Be the first.</div>'}</div>`;
  }
  $('#view').innerHTML = `<div class="narrow">${body}</div>`;
  if($('#poll')) $('#poll').onclick = async e => { const b = e.target.closest('[data-o]'); if(!b) return; if(!A.canTalk()) return H.toast("Your account can't vote yet", 1);
    try { await S.set('votes', `${id}_${H.AUTH.uid}`, { cpost: id, uid: H.AUTH.uid, opt: +b.dataset.o }); viewQ(id) } catch(err){ H.toast("Couldn't vote: " + (err.code||err.message), 1) } };
  if($('#qSend')) $('#qSend').onclick = async () => {
    const text = $('#qAns').value.trim(); if(text.length < 2) return H.toast('Write an answer first', 1);
    if(window.rude(text)) return H.toast("Let's keep it friendly. Please reword that.", 1);
    const board = myBoard(), live = board === 'adults' && !!A.me.trusted;
    try { await S.add('answers', { cpost: id, board, uid: H.AUTH.uid, username: A.me.username, badge: badgeOf(A.me), text, status: live ? 'live' : 'pending', created: A.nowIso() }); H.toast(live ? 'Posted' : 'Sent. A moderator will check it.'); viewQ(id) }
    catch(err){ H.toast("Couldn't post: " + (err.code||err.message), 1) } };
  $('#view').querySelectorAll('.ans').forEach(c => c.addEventListener('click', async e => {
    const aid = c.dataset.a;
    if(e.target.closest('[data-clap]')){ if(!A.canTalk()) return H.toast("Your account can't react yet", 1); const key = `a_${aid}_${H.AUTH.uid}`, cur = await S.get('reacts', key).catch(() => null);
      try { cur ? await S.del('reacts', key) : await S.set('reacts', key, { post: 'a_' + aid, uid: H.AUTH.uid, r: '👏' }) } catch(err){} return viewQ(id) }
    if(e.target.closest('[data-rep]')){ const why = prompt('What is wrong with this answer? (a moderator will look at it)'); if(!why) return;
      await S.add('reports', { kind: 'answer', target: aid, post: id, uid: H.AUTH.uid, username: A.me.username, reason: why.slice(0,300), status: 'open', created: A.nowIso() }).catch(() => {}); H.toast('Thanks. A moderator will look at it.') }
  }));
}

/* ---------- new question / article / update / poll (people with "Post articles") ---------- */
function composer(el){
  const { $, $$ } = H;
  if(!H.can('postArticles')){ el.innerHTML = '<div class="cd empty"><b>Moderators and the media team post here</b>Use Ask the moderators to suggest a question.</div>'; return }
  let cover = '';
  el.innerHTML = `<div class="narrow"><div class="cd" style="display:grid;gap:10px">
    <div class="chips" id="cT">${Object.entries(TYPES).map(([k,v],i) => `<button type="button" data-v="${k}" class="${i===0?'on':''}">${v[0]}</button>`).join('')}</div>
    <label class="fld"><span id="cTl">Question</span><input id="cTitle" maxlength="140"></label>
    <label class="fld" id="cBodyF"><span>Text (optional for questions)</span><textarea id="cBody" rows="5" maxlength="3000"></textarea></label>
    <label class="fld" id="cOptF" hidden><span>Poll options, one per line (2–6)</span><textarea id="cOpts" rows="4"></textarea></label>
    <div id="cCovF" hidden><div class="lbl">Cover photo (optional, no under-18s)</div><div id="cCovP"></div><label class="btn g sm" style="cursor:pointer;margin-top:4px">Choose a photo<input type="file" id="cCov" accept="image/*" hidden></label></div>
    <label class="fld"><span>Who sees it</span><select id="cBoard"><option value="both">Everyone (adults and under-18 boards)</option><option value="adults">Adults board only</option><option value="u18">Under-18 board only</option></select></label>
    <div class="trow"><span>Pin to the top (e.g. question of the week)</span><button class="tog" id="cPin" aria-label="Pin"></button></div>
    <button class="btn or block" id="cPost">Post</button></div></div>`;
  const type = () => ($('#cT button.on') || {}).dataset?.v;
  const sync = () => { const t = type(); $('#cTl').textContent = { question:'Question', article:'Headline', update:'Update title', poll:'Poll question' }[t]; $('#cOptF').hidden = t !== 'poll'; $('#cCovF').hidden = t !== 'article' };
  $('#cT').onclick = e => { const b = e.target.closest('button'); if(!b) return; $$('#cT button').forEach(x => x.classList.toggle('on', x === b)); sync() };
  $('#cPin').onclick = () => $('#cPin').classList.toggle('on');
  $('#cCov').onchange = async e => { const f = e.target.files[0]; if(!f) return; cover = await H.shrinkImage(f, 1200, .72); $('#cCovP').innerHTML = `<img src="${safeSrc(cover)}" alt="" style="width:100%;max-height:180px;object-fit:cover;border-radius:12px">` };
  $('#cPost').onclick = async () => {
    const t = type(), title = $('#cTitle').value.trim(); if(title.length < 3) return H.toast('Add a title', 1);
    const options = t === 'poll' ? $('#cOpts').value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 6) : [];
    if(t === 'poll' && options.length < 2) return H.toast('Add at least 2 options', 1);
    try { await H.S.add('cposts', { type: t, board: $('#cBoard').value, title, body: $('#cBody').value.trim(), options, cover: t === 'article' ? cover : '', pinned: $('#cPin').classList.contains('on'), authorUid: H.AUTH.uid, author: (A.me && A.me.username) || H.AUTH.name || 'Éanna Basketball', created: A.nowIso() });
      await A.logMod('Community post', TYPES[t][0], title); H.toast('Posted'); location.hash = '#club/community' }
    catch(err){ H.toast("Couldn't post: " + (err.code||err.message), 1) }
  };
  sync();
}

/* ---------- Ask the moderators ---------- */
async function viewAsk(sub){
  const { esc, $, $$, setHead } = H, S = H.S;
  setHead('Ask the moderators', 'Only moderators see this', '#club/community');
  if(!H.AUTH.email || !A.me){ location.hash = '#join'; return }
  if(sub === 'mine'){
    const mine = (await S.list('inbox', [['uid','==',H.AUTH.uid]]).catch(() => [])).sort((a,b) => (b.created||'').localeCompare(a.created||''));
    $('#view').innerHTML = `<div class="narrow">${mine.map(r => `<div class="cd" style="display:grid;gap:5px"><div class="row sp"><span class="pill p-nv">${esc(r.type)}</span><span class="pill ${r.status==='answered'?'p-ok':'p-warn'}">${r.status==='answered'?'Answered':'Sent'}</span></div><div style="white-space:pre-wrap">${esc(r.text)}</div><div class="sm mut">${ago(r.created)}</div>${r.reply ? `<div class="replyq"><b>${esc(r.repliedBy || 'Moderator')}</b><br>${esc(r.reply)}</div>` : ''}</div>`).join('') || '<div class="cd empty"><b>No requests yet</b></div>'}<a class="btn g block" href="#ask">Ask something else</a></div>`;
    return;
  }
  const kinds = [['Question','❓ A question','About the club, the hub, a team, anything'],['Tech problem',"🛠 Something isn't working",'A bug, a wrong score, can\'t sign in'],['Suggestion','💡 An idea or suggestion',"Something you'd like the hub or club to do"]];
  $('#view').innerHTML = `<div class="narrow"><div class="cd" style="display:grid;gap:8px">${kinds.map(([v,t,d],i) => `<button class="choice ${i===0?'on':''}" data-v="${v}"><b>${t}</b><span class="sm mut">${d}</span></button>`).join('')}
    <label class="fld"><span>Write it here</span><textarea id="askT" rows="4" maxlength="1000"></textarea></label>
    <div class="banner b-pu" id="askDev" hidden>We'll add your phone and browser so the problem is easier to fix. Nothing else is sent.</div>
    <button class="btn or block" id="askGo">Send to the moderators</button><a class="btn g block" href="#ask/mine">My requests</a></div></div>`;
  let kind = 'Question';
  $$('.choice').forEach(b => b.onclick = () => { kind = b.dataset.v; $$('.choice').forEach(x => x.classList.toggle('on', x === b)); $('#askDev').hidden = kind !== 'Tech problem' });
  $('#askGo').onclick = async () => { const text = $('#askT').value.trim(); if(text.length < 3) return H.toast('Write something first', 1);
    const ua = navigator.userAgent, device = kind === 'Tech problem' ? `${/iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Other'} · ${/CriOS|Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : /Firefox/.test(ua) ? 'Firefox' : 'Browser'}${window.matchMedia('(display-mode: standalone)').matches ? ' · installed app' : ''}` : '';
    try { await S.add('inbox', { uid: H.AUTH.uid, username: A.me.username, type: kind, text, device, status: 'sent', created: A.nowIso() }); H.toast("Sent. You'll get a notification when a moderator replies."); location.hash = '#ask/mine' }
    catch(err){ H.toast("Couldn't send: " + (err.code||err.message), 1) } };
}

/* ---------- moderation: answers, reports on answers, inbox ---------- */
MODQ.push({
  task: 'moderate', label: 'Community',
  async load(){
    const S = H.S;
    const [pend, reps, inbox, cps] = await Promise.all([S.list('answers', [['status','==','pending']]).catch(() => []), S.list('reports', [['status','==','open']]).catch(() => []), S.list('inbox', [['status','==','sent']]).catch(() => []), S.list('cposts').catch(() => [])]);
    const qTitle = id => (cps.find(c => c.id === id) || {}).title || 'a question';
    const users = {};
    const getU = async uid => users[uid] || (users[uid] = await S.get('users', uid).catch(() => null));
    const items = [];
    for(const a of pend) items.push({ id: 'a' + a.id, kind: a.board === 'u18' ? 'Answer · under-18' : 'Answer', cls: 'post', title: a.text.slice(0, 80), who: `${a.username} · on "${qTitle(a.cpost)}"`, body: a.text, created: a.created,
      actions: [['Approve', async () => { await S.update('answers', a.id, { status: 'live' }); const u = await getU(a.uid); if(u){ const ok = (u.okCount||0) + 1; await S.update('users', a.uid, { okCount: ok, trusted: ok >= 3 && u.age === '18+' }).catch(() => {}) } await A.logMod('Answer approved', a.username, a.text.slice(0,60)); await notify(a.uid, 'Your answer is live', '#q/' + a.cpost) }],
                ['Hide', async () => { await S.update('answers', a.id, { status: 'hidden' }); await A.logMod('Answer hidden', a.username, a.text.slice(0,60)) }],
                ['Mute 7 days', async () => { await S.update('answers', a.id, { status: 'hidden' }); await S.update('users', a.uid, { mutedUntil: new Date(Date.now() + 7*864e5).toISOString(), mutedMs: Date.now() + 7*864e5 }); await A.logMod('Muted 7 days', a.username, a.text.slice(0,60)); await notify(a.uid, "You've been muted for 7 days for breaking the community rules.", '#me') }, 'r']] });
    for(const r of reps.filter(r => r.kind === 'answer')){ const a = await S.get('answers', r.target).catch(() => null);
      items.push({ id: 'ra' + r.id, kind: 'Reported answer', cls: 'report', title: a ? a.text.slice(0, 80) : '(already removed)', who: `${a ? a.username : ''} · reported by ${r.username}: "${r.reason}"`, body: a ? a.text : '', created: r.created,
        actions: [['Keep it', async () => { await S.update('reports', r.id, { status: 'closed' }); await A.logMod('Report closed', r.username, 'answer kept') }],
                  ['Hide answer', async () => { if(a) await S.update('answers', a.id, { status: 'hidden' }); await S.update('reports', r.id, { status: 'closed' }); await A.logMod('Answer hidden after report', a ? a.username : '', r.reason) }],
                  ['Mute 7 days', async () => { if(a){ await S.update('answers', a.id, { status: 'hidden' }); await S.update('users', a.uid, { mutedUntil: new Date(Date.now() + 7*864e5).toISOString(), mutedMs: Date.now() + 7*864e5 }) } await S.update('reports', r.id, { status: 'closed' }); await A.logMod('Muted 7 days', a ? a.username : '', r.reason) }, 'r']] }) }
    for(const m of inbox) items.push({ id: 'i' + m.id, kind: 'Inbox · ' + m.type, cls: 'help', title: m.text.slice(0, 80), who: `${m.username}${m.device ? ' · ' + m.device : ''}`, body: m.text, created: m.created,
      reply: async text => { await S.update('inbox', m.id, { status: 'answered', reply: text, repliedBy: (A.me && A.me.username ? A.me.username + ' · ' : '') + 'Moderator', repliedAt: A.nowIso() }); await A.logMod('Replied', m.username, m.text.slice(0,60)); await notify(m.uid, 'A moderator replied to you', '#ask/mine') } });
    return items;
  },
  async tools(el){
    const qs = (await H.S.list('cposts').catch(() => [])).sort((a,b) => (b.created||'').localeCompare(a.created||'')).slice(0, 12);
    el.innerHTML = `<div class="lbl">Community posts</div>${qs.map(q => `<div class="row" style="gap:6px;padding:6px 0;border-bottom:1px solid var(--line)"><span class="pill ${(TYPES[q.type]||TYPES.question)[1]}">${(TYPES[q.type]||TYPES.question)[0]}</span><a class="f sm" href="#q/${encodeURIComponent(q.id)}">${H.esc(q.title)}</a><button class="btn g sm" data-pin="${H.esc(q.id)}">${q.pinned ? 'Unpin' : 'Pin'}</button><button class="btn r sm" data-del="${H.esc(q.id)}">✕</button></div>`).join('') || '<div class="sm mut">None yet.</div>'}
      ${H.can('postArticles') ? '<a class="btn g sm" href="#club/community/new" style="margin-top:8px">＋ New post</a>' : ''}`;
    el.onclick = async e => { const p = e.target.closest('[data-pin]'), d = e.target.closest('[data-del]');
      if(p){ const q = qs.find(x => x.id === p.dataset.pin); await H.S.update('cposts', q.id, { pinned: !q.pinned }); H.route() }
      if(d){ if(!confirm('Delete this post and its answers?')) return; const id = d.dataset.del; for(const a of await H.S.list('answers', [['cpost','==',id]]).catch(() => [])) await H.S.del('answers', a.id).catch(() => {}); await H.S.del('cposts', id); await A.logMod('Community post deleted', '', id); H.route() } };
  }
});

/* ---------- the Moderation tab ---------- */
async function adminModeration(nav){
  const { esc, $, $$ } = H;
  $('#view').innerHTML = nav + '<div class="empty"><b>Loading…</b></div>';
  const provs = MODQ.filter(p => H.can(p.task));
  const groups = await Promise.all(provs.map(async p => ({ p, items: await p.load().catch(e => { console.warn(p.label, e); return [] }) })));
  const all = groups.flatMap(g => g.items.map(i => ({ ...i, grp: g.p.label }))).sort((a,b) => (a.created||'').localeCompare(b.created||''));
  const f = H.lsGet('eanna-hub-mf', 'all');
  const shown = all.filter(i => f === 'all' || (f === 'reports' ? i.cls === 'report' : f === 'inbox' ? i.cls === 'help' : i.cls === 'post'));
  const log = (await H.S.list('modlog').catch(() => [])).sort((a,b) => (b.at||'').localeCompare(a.at||'')).slice(0, 40);
  $('#view').innerHTML = nav + `<div class="cards"><div>
    <div class="seg" id="mfSeg">${[['all',`All (${all.length})`],['posts','Waiting'],['reports','Reports'],['inbox','Inbox']].map(([v,l]) => `<button data-v="${v}" class="${f===v?'on':''}">${l}</button>`).join('')}</div>
    ${shown.map(i => `<div class="cd qitem ${i.cls}" data-q="${esc(i.id)}" style="display:grid;gap:6px;margin-top:8px"><div class="row sp"><span class="pill ${i.cls==='report'?'p-no':i.cls==='help'?'p-or':'p-pu'}">${esc(i.kind)}</span><span class="sm mut">${i.created ? new Date(i.created).toLocaleString('en-IE',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) : ''}</span></div>
      <div class="sm mut">${esc(i.who)}</div><div style="white-space:pre-wrap">${esc(i.body || i.title)}</div>${i.img ? `<img src="${safeSrc(i.img)}" alt="" style="max-width:220px;border-radius:10px">` : ''}
      ${i.reply ? `<label class="fld"><span>Your reply (only they see it)</span><textarea rows="2" class="mrep"></textarea></label><button class="btn sm" data-reply style="justify-self:start">Send reply</button>` : `<div class="row wrap" style="gap:6px">${i.actions.map((a,k) => `<button class="btn ${a[2]==='r'?'r':k?'g':''} sm" data-act="${k}">${esc(a[0])}</button>`).join('')}</div>`}</div>`).join('') || '<div class="cd empty" style="margin-top:8px"><b>All clear</b>New posts, answers, reports and messages show here.</div>'}
  </div><div>
    ${provs.map((p,k) => p.tools ? `<div class="cd" id="mt${k}"></div>` : '').join('')}
    ${H.card('Moderation log', log.map(l => `<div class="sm" style="padding:5px 0;border-bottom:1px solid var(--line)"><b>${esc(l.by)}</b> · ${esc(l.action)}${l.target ? ' · ' + esc(l.target) : ''}<div class="mut">${esc(l.note||'')} ${l.at ? '· ' + new Date(l.at).toLocaleString('en-IE',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) : ''}</div></div>`).join('') || '<div class="sm mut">Nothing yet.</div>')}
  </div></div>`;
  provs.forEach((p,k) => { if(p.tools) p.tools($('#mt' + k)) });
  $$('#mfSeg button').forEach(b => b.onclick = () => { H.lsSet('eanna-hub-mf', b.dataset.v); H.route() });
  $$('[data-q]').forEach(card => card.addEventListener('click', async e => {
    const i = all.find(x => x.id === card.dataset.q);
    const b = e.target.closest('[data-act]'), r = e.target.closest('[data-reply]');
    try {
      if(b){ b.disabled = true; await i.actions[+b.dataset.act][1](); H.toast('Done'); H.route() }
      if(r){ const t = card.querySelector('.mrep').value.trim(); if(!t) return H.toast('Write a reply first', 1); r.disabled = true; await i.reply(t); H.toast('Reply sent'); H.route() }
    } catch(err){ console.error(err); H.toast("Couldn't do that: " + (err.code||err.message), 1); if(b) b.disabled = false; if(r) r.disabled = false }
  }));
}

PLUG.push({
  routes: ['q', 'ask'], tab: 'club',
  async start(){ H = window.Hub; A = window.HubAccounts; H.V.q = id => viewQ(id); H.V.ask = sub => viewAsk(sub) },
  adminTabs(){ return [['moderation', 'Moderation', 'moderate', adminModeration]] }
});
})();
