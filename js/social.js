// Éanna Hub, Stage 2: accounts (sign-up, profiles, parent approval), with the community parts added on top.
// Loads before app.js and plugs in through window.HubPlugins; app.js gives it window.Hub (helpers, store, auth).
//
// Collections (see firestore.rules)
//  users/{uid}          { username, uname, kind:'member'|'supporter', role, teams:[confirmed], teamsPending:[], since, fav, interests:[], age:'13-15'|'16-17'|'18+', photo, status:'active'|'pending-parent'|'frozen', created }
//  usernames/{uname}    { uid }                         one per username, so names are unique
//  accountPrivate/{uid} { email, fullName, parentEmail }  only the person and moderators with "accounts"
//  parentReqs/{uid}     { childUid, username, childName, childKey, team, parentEmail, regKey, status:'pending'|'approved'|'declined'|'check', controls:{stats,answer,notify} }
//  reglist/{key}        { child, team, parentEmail }    the club's registration list (moderators only); key = parentEmail|child-name
//  photoReqs/{uid}      { data, created }               profile photos waiting for a moderator (18+ only)
//  modlog/{id}          { by, action, target, note, at }
(function(){
'use strict';
const PLUG = window.HubPlugins = window.HubPlugins || [];
let H = null;                 // window.Hub, set at start
let ME = null;                // my users doc (null = no account yet)
let MYREQ = null;             // my parentReqs doc (13–15s)
let LOADED = false;

const ROLES = ['Player','Parent / guardian','Coach','Team manager','Committee','Volunteer','Table official','Former player'];
const INTERESTS = ['Results','Top performers','Team news','Photos','Questions','Game days','Events'];
const AGES = [['u13','Under 13'],['13-15','13–15'],['16-17','16–17'],['18+','18 or over']];
const uname = s => String(s||'').trim().toLowerCase();
const okName = s => /^[a-z0-9_.]{3,20}$/.test(s);
const childKeyOf = n => String(n||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z ]/g,'').trim().replace(/\s+/g,'-');
const regKeyOf = (email, child) => `${String(email||'').trim().toLowerCase()}|${childKeyOf(child)}`;
const initials = u => (String(u||'').replace(/[^a-z0-9]/gi,'').slice(0,2) || '?').toUpperCase();
const avatar = (u, size=40) => u && u.photo ? `<img class="ava img" src="${safeSrc(u.photo)}" alt="" style="width:${size}px;height:${size}px">` : `<span class="ava" style="width:${size}px;height:${size}px;font-size:${Math.round(size/2.8)}px">${H.esc(initials(u && u.username))}</span>`;
const isMod = t => H.can(t || 'accounts');
const signedIn = () => !!(H && H.AUTH.email);
const nowIso = () => new Date().toISOString();
async function logMod(action, target, note){ try { await H.S.add('modlog', { by: H.AUTH.name || H.AUTH.email, action, target, note: note || '', at: nowIso() }) } catch(e){ console.warn('log', e) } }

// What my account can do right now
const accountState = () => !ME ? 'none' : ME.status === 'frozen' ? 'frozen' : ME.status === 'waitlist' ? 'waitlist' : ME.status === 'pending-parent' ? (MYREQ && MYREQ.status === 'approved' ? 'active' : 'waiting') : 'active';

async function loadMe(){
  ME = null; MYREQ = null; LOADED = false;
  const a = H.AUTH; if(!a.email || !a.uid){ LOADED = true; return }
  try {
    ME = await H.S.get('users', a.uid);
    if(ME && ME.age === '13-15'){
      MYREQ = await H.S.get('parentReqs', a.uid).catch(() => null);
      // once a parent has approved, switch the account on
      if(MYREQ && MYREQ.status === 'approved' && ME.status === 'pending-parent'){ await H.S.update('users', a.uid, { status:'active' }).catch(() => {}); ME.status = 'active' }
    }
    if(ME && (!ME.lastSeen || ME.lastSeen.slice(0,10) !== nowIso().slice(0,10))){ ME.prevSeen = ME.lastSeen || ''; H.S.update('users', a.uid, { lastSeen: nowIso() }).catch(() => {}) }
  } catch(e){ console.warn('account', e) }
  LOADED = true;
}

/* ---------- small UI helpers ---------- */
const chipSet = (id, opts, on) => `<div class="chips" id="${id}">${opts.map(o => `<button type="button" data-v="${H.esc(o)}" class="${(on||[]).includes(o)?'on':''}">${H.esc(o)}</button>`).join('')}</div>`;
const chipVals = id => [...document.querySelectorAll(`#${id} button.on`)].map(b => b.dataset.v);
function wireChips(id, single){ const el = document.getElementById(id); if(!el) return;
  el.addEventListener('click', e => { const b = e.target.closest('button'); if(!b) return; if(single) el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); else b.classList.toggle('on') }) }
const badgeRow = u => {
  if(!u) return '';
  const b = [];
  if(u.kind === 'supporter') b.push('<span class="pill p-or">Supporter</span>'); else if(u.role) b.push(`<span class="pill p-pu">${H.esc(u.role)}</span>`);
  (u.teams || []).forEach(t => b.push(`<span class="pill p-nv">${H.esc(t)}</span>`));
  if(u.since) b.push(`<span class="pill p-nv">Member since ${H.esc(u.since)}</span>`);
  return `<div class="row wrap" style="gap:5px">${b.join('')}</div>`;
};

/* ---------- views ---------- */
const V = {};

// Join the hub: sign in, then make a profile
V.join = async () => {
  const { esc, setHead, $ } = H;
  setHead('Join the Éanna Hub', 'Players, parents, coaches and supporters', '#more');
  if(!signedIn()){
    $('#view').innerHTML = `<div class="narrow">
      <div class="cd" style="text-align:center;padding:24px 16px"><img src="assets/crest.png" alt="" style="width:84px"><div class="h2" style="margin-top:6px">Join the hub</div>
        <p class="mut">Follow your teams, post team news, answer the club's questions and get notifications. Anyone can look at results without an account.</p>
        <button class="btn block" id="jIn">Continue with Google</button>
        ${H.S.mode === 'demo' ? `<div class="banner b-pu" style="margin-top:12px;text-align:left">Demo mode: try it as a test person instead. Type any email, e.g. <b>sarah@example.com</b>.</div><div class="row" style="gap:6px;margin-top:8px"><label class="fld f"><span>Test email</span><input id="jDemo" placeholder="name@example.com" autocomplete="off"></label><button class="btn g" id="jDemoGo">Sign in</button></div>` : ''}
      </div>
      ${H.card('Who can join', `<ul class="sm" style="margin:6px 0 0;padding-left:18px"><li><b>Members</b>: players 13 and over, parents, coaches, managers, volunteers and committee</li><li><b>Supporters</b>: fans, old players and family, 18 and over</li><li><b>Under 13s</b> don't have their own account. A parent signs up and follows the team.</li><li>13–15s need a parent to approve their account.</li></ul>`)}</div>`;
    $('#jIn').onclick = async () => { try { await H.S.signIn() } catch(e){ H.toast(e.code === 'popup-blocked' || e.code === 'closed' ? e.message : "Sign-in didn't finish: " + (e.code || e.message), 1) } };
    if($('#jDemoGo')) $('#jDemoGo').onclick = async () => { const e = $('#jDemo').value.trim().toLowerCase(); if(!/^\S+@\S+\.\S+$/.test(e)) return H.toast('Type an email', 1); await H.S.signInAs(e) };
    return;
  }
  if(!LOADED) await loadMe();
  if(ME){ location.hash = '#me'; return }
  profileForm(null);
};

function profileForm(u){
  const { esc, $, $$ } = H;
  const edit = !!u; u = u || {};
  const teams = H.allTeams();
  const age0 = u.age || '';
  $('#view').innerHTML = `<div class="narrow">
    ${edit ? '' : `<div class="banner b-pu">Signed in as <b>${esc(H.AUTH.email)}</b>. Your email is never shown to other people.</div>`}
    <div class="cd">
      ${edit ? '' : `<div class="lbl">I'm…</div>${chipSet('pKind', ['In the club','A supporter'], [u.kind === 'supporter' ? 'A supporter' : 'In the club'])}
      <div class="lbl" style="margin-top:12px">My age</div><div class="chips" id="pAge">${AGES.map(([v,l]) => `<button type="button" data-v="${v}" class="${age0===v?'on':''}">${l}</button>`).join('')}</div>
      <div id="pU13" class="banner b-warn" hidden style="margin-top:8px">Under 13s don't have their own account. Ask a parent to sign up: they can follow your team and see your results.</div>`}
      <div id="pRest">
        <label class="fld" style="margin-top:12px"><span>Username (3–20 letters, numbers, _ or .)</span><input id="pUser" value="${esc(u.username||'')}" maxlength="20" autocapitalize="off" autocomplete="off" placeholder="e.g. hoopsqueen"></label>
        <div class="sm mut" id="pUserMsg" style="margin:3px 2px 0"></div>
        <div id="pMember">
          <label class="fld" style="margin-top:10px"><span>Role in the club</span><select id="pRole">${ROLES.map(r => `<option ${u.role===r?'selected':''}>${esc(r)}</option>`).join('')}</select></label>
          <div class="lbl" style="margin-top:12px">My team(s) · tap every team you're on</div>
          <div class="chips" id="pTeams" style="max-height:170px;overflow:auto">${teams.map(t => `<button type="button" data-v="${esc(t)}" class="${(u.teams||[]).concat(u.teamsPending||[]).includes(t)?'on':''}">${esc(t)}</button>`).join('')}</div>
          <div class="sm mut" style="margin-top:4px">A moderator confirms each team before it shows on your profile.</div>
        </div>
        <div class="grid2" style="margin-top:10px"><label class="fld"><span>Member since</span><input id="pSince" inputmode="numeric" maxlength="4" value="${esc(u.since||'')}" placeholder="e.g. 2019"></label><label class="fld"><span>Favourite player or team</span><input id="pFav" maxlength="40" value="${esc(u.fav||'')}"></label></div>
        <div class="lbl" style="margin-top:12px">Interested in</div>${chipSet('pInt', INTERESTS, u.interests || ['Results','Top performers','Team news'])}
        <div id="pKid" hidden>
          <div class="banner b-warn" style="margin-top:12px">13–15s need a parent or guardian to approve the account. The club checks their email against its registration list.</div>
          <div class="grid2" style="margin-top:8px"><label class="fld"><span>Your full name (as registered with the club)</span><input id="pFull" maxlength="60" autocomplete="name"></label><label class="fld"><span>Parent's email (as registered with the club)</span><input id="pPar" type="email" maxlength="80" autocomplete="off"></label></div>
          <div class="sm mut" style="margin-top:4px">Only moderators and your parent see your full name and their email.</div>
        </div>
        <div id="pPhotoBox" hidden>
          <div class="lbl" style="margin-top:12px">Profile photo (18+ only, optional)</div>
          <div class="row" style="gap:10px"><span id="pPhotoPrev">${avatar(u, 52)}</span><label class="btn g sm" style="cursor:pointer">Choose a photo<input type="file" id="pPhoto" accept="image/*" hidden></label></div>
          <div class="sm mut" style="margin-top:4px">A moderator checks each new photo before others see it.</div>
        </div>
      </div>
    </div>
    <button class="btn or block" id="pSave">${edit ? 'Save profile' : 'Create my account'}</button>
    ${edit ? '<a class="btn g block" href="#me" style="margin-top:8px">Cancel</a>' : ''}
  </div>`;
  wireChips('pKind', true); wireChips('pAge', true); wireChips('pTeams'); wireChips('pInt');
  let photo = null;
  const kind = () => edit ? (u.kind || 'member') : (chipVals('pKind')[0] === 'A supporter' ? 'supporter' : 'member');
  const age = () => edit ? u.age : (document.querySelector('#pAge button.on') || {}).dataset?.v;
  const sync = () => { const k = kind(), a = age();
    if($('#pU13')) $('#pU13').hidden = a !== 'u13';
    $('#pRest').hidden = a === 'u13';
    $('#pMember').hidden = k === 'supporter';
    $('#pKid').hidden = edit || a !== '13-15' || k === 'supporter';
    $('#pPhotoBox').hidden = a !== '18+';
    if(!edit && k === 'supporter' && a && a !== '18+'){ $('#pUserMsg').textContent = 'Supporter accounts are 18+ only. Pick "In the club" if you play or have family in the club.' } };
  ['pKind','pAge'].forEach(id => { const el = document.getElementById(id); if(el) el.addEventListener('click', () => setTimeout(sync)) });
  sync();
  let t;
  $('#pUser').oninput = () => { clearTimeout(t); const n = uname($('#pUser').value); const m = $('#pUserMsg');
    if(!n){ m.textContent = ''; return } if(!okName(n)){ m.textContent = 'Use 3–20 letters, numbers, _ or .'; return }
    t = setTimeout(async () => { const x = await H.S.get('usernames', n).catch(() => null); m.textContent = x && x.uid !== H.AUTH.uid ? '✕ Taken, try another' : '✓ Available' }, 350) };
  $('#pPhoto').onchange = async e => { const f = e.target.files[0]; if(!f) return; try { photo = await H.shrinkImage(f, 360, .8); $('#pPhotoPrev').innerHTML = `<img class="ava img" src="${safeSrc(photo)}" alt="" style="width:52px;height:52px">` } catch(err){ H.toast("Couldn't read that photo", 1) } };
  $('#pSave').onclick = async () => {
    const k = kind(), a = age(), n = uname($('#pUser').value);
    if(!edit && !a) return H.toast('Pick your age', 1);
    if(a === 'u13') return;
    if(k === 'supporter' && a !== '18+') return H.toast('Supporter accounts are 18+ only', 1);
    if(!okName(n)) return H.toast('Pick a username: 3–20 letters, numbers, _ or .', 1);
    if(window.rude(n) || window.rude($('#pUser').value)) return H.toast('Please pick a different username.', 1);
    const STAFF = ['Coach', 'Team manager', 'Committee'];
    if(k !== 'supporter' && STAFF.includes($('#pRole').value) && $('#pRole').value !== (u.role || '') && !H.AUTH.member)
      return H.toast("Coach, manager and committee roles come from the club's staff list. Ask the committee to add your email, or pick another role for now.", 1);
    const teamsSel = k === 'supporter' ? [] : chipVals('pTeams');
    const since = $('#pSince').value.trim();
    if(since && !/^(19|20)\d\d$/.test(since)) return H.toast('Member since should be a year, e.g. 2019', 1);
    const kid = !edit && a === '13-15' && k !== 'supporter';
    const full = kid ? $('#pFull').value.trim() : '', par = kid ? $('#pPar').value.trim().toLowerCase() : '';
    if(kid && (full.split(/\s+/).length < 2)) return H.toast('Add your first and last name', 1);
    if(kid && !/^\S+@\S+\.\S+$/.test(par)) return H.toast("Add your parent's email", 1);
    if(kid && par === H.AUTH.email.toLowerCase()) return H.toast("That's your own email. Use your parent's.", 1);
    const btn = $('#pSave'); btn.disabled = true; btn.textContent = 'Saving…';
    try {
      const S = H.S, uid = H.AUTH.uid;
      // username: claim the new one before letting go of the old one
      const taken = await S.get('usernames', n).catch(() => null);
      if(taken && taken.uid !== uid){ btn.disabled = false; btn.textContent = edit ? 'Save profile' : 'Create my account'; return H.toast('That username is taken', 1) }
      if(!taken) await S.set('usernames', n, { uid });
      if(edit && u.uname && u.uname !== n) await S.del('usernames', u.uname).catch(() => {});
      const common = { username: $('#pUser').value.trim(), uname: n, role: k === 'supporter' ? 'Supporter' : $('#pRole').value, since, fav: $('#pFav').value.trim(), interests: chipVals('pInt') };
      if(edit){
        const confirmed = (u.teams || []).filter(x => teamsSel.includes(x));
        await S.update('users', uid, { ...common, teamsPending: teamsSel.filter(x => !confirmed.includes(x)), teams: confirmed });
      } else {
        const wl = await S.get('settings', 'launch').catch(() => null);
        await S.set('users', uid, { ...common, kind: k, age: a, teams: [], teamsPending: teamsSel, photo: '', status: wl && wl.waitlist ? 'waitlist' : kid ? 'pending-parent' : 'active', created: nowIso() });
        await S.set('accountPrivate', uid, { email: H.AUTH.email, fullName: full, parentEmail: par });
        if(kid) await S.set('parentReqs', uid, { childUid: uid, username: common.username, childName: full, childKey: childKeyOf(full), team: teamsSel[0] || '', parentEmail: par, regKey: regKeyOf(par, full), status: 'pending', controls: { stats: true, answer: true, notify: true }, created: nowIso() });
      }
      if(photo && a === '18+') await S.set('photoReqs', uid, { data: photo, username: common.username, created: nowIso() });
      await loadMe();
      H.toast(edit ? 'Profile saved' : ME && ME.status === 'waitlist' ? "You're on the waitlist!" : 'Welcome to the Éanna Hub!');
      location.hash = '#me';
    } catch(e){ console.error(e); btn.disabled = false; btn.textContent = edit ? 'Save profile' : 'Create my account';
      const banned = !edit && await S.get('bans', uid).catch(() => null);
      H.toast(banned ? "This account has been removed by the club's moderators and can't sign up again. Contact the club if you think this is a mistake." : "Couldn't save: " + (e.code || e.message), 1) }
  };
}

// My profile
V.me = async (sub) => {
  const { esc, setHead, $ } = H;
  setHead('My account', 'Éanna Hub', '#more');
  if(!signedIn()){ location.hash = '#join'; return }
  if(!LOADED) await loadMe();
  if(!ME){ location.hash = '#join'; return }
  if(sub === 'edit') return profileForm(ME);
  const st = accountState();
  const link = `${location.origin}${location.pathname}#parent`;
  const pendingPhoto = ME.age === '18+' ? await H.S.get('photoReqs', H.AUTH.uid).catch(() => null) : null;
  const kids = await myChildren();
  $('#view').innerHTML = `<div class="narrow">
    <div class="tc"><div class="row" style="gap:14px">${avatar(ME, 64)}<div class="f"><div class="h2" style="color:#fff;margin:0">${esc(ME.username)}</div><div style="margin-top:6px">${badgeRow(ME)}</div></div></div></div>
    ${st === 'waiting' ? `<div class="cd" style="border-left:4px solid var(--orange)"><b>Waiting for your parent</b><p class="sm" style="margin:6px 0">Your parent needs to approve your account before you can post or answer questions. Send them this link. They sign in with <b>${esc((MYREQ && MYREQ.parentEmail) || 'the email you gave')}</b> and tap Approve:</p>
      <div class="row" style="gap:6px"><input class="fld f" id="mLink" readonly value="${esc(link)}" style="padding:9px;border-radius:10px"><button class="btn g sm" id="mCopy">Copy</button>${navigator.share ? '<button class="btn sm" id="mShare">Share</button>' : ''}</div>
      ${MYREQ && MYREQ.status === 'check' ? '<div class="banner b-pu" style="margin-top:8px">A moderator is checking with the club. This can take a day or two.</div>' : ''}
      ${MYREQ && MYREQ.status === 'declined' ? '<div class="banner b-warn" style="margin-top:8px">Your parent said no, or said this isn\'t their child. Talk to your coach if that\'s a mistake.</div>' : ''}</div>` : ''}
    ${st === 'waitlist' ? `<div class="cd" style="border-left:4px solid var(--purple)"><b>You're on the waitlist</b><p class="sm" style="margin:6px 0">The hub is opening team by team. Before you're let in, a moderator checks your team${ME.role && /coach|manager|committee/i.test(ME.role) ? ` and that the club has you down as a ${esc(ME.role.toLowerCase())}` : ''}${ME.age === '13-15' ? ', and a parent approves your account' : ''}. You'll get a notification when you're in. Results, fixtures and team pages are open to everyone in the meantime.</p>${ME.age === '13-15' && !(MYREQ && MYREQ.status === 'approved') ? `<div class="sm" style="margin-top:6px">Send your parent this link to approve you now: <b>${esc(link)}</b></div>` : ''}</div>` : ''}
    ${st === 'frozen' ? '<div class="cd" style="border-left:4px solid var(--no)"><b>Account paused</b><p class="sm mut" style="margin:6px 0 0">A moderator has paused this account. Contact the club if you think that\'s a mistake.</p></div>' : ''}
    ${(ME.teamsPending||[]).length ? `<div class="banner b-pu">Waiting for a moderator to confirm: <b>${ME.teamsPending.map(esc).join(', ')}</b></div>` : ''}
    ${pendingPhoto ? '<div class="banner b-pu">Your new profile photo is waiting for a moderator.</div>' : ''}
    ${H.card('About me', [['Role', ME.kind === 'supporter' ? 'Supporter' : ME.role], ['Teams', (ME.teams||[]).join(', ') || '—'], ['Member since', ME.since || '—'], ['Favourite', ME.fav || '—'], ['Interested in', (ME.interests||[]).join(', ') || '—']].map(r => `<div class="row sp sm" style="padding:5px 0;border-bottom:1px solid var(--line)"><span class="mut">${r[0]}</span><b style="text-align:right">${esc(r[1])}</b></div>`).join(''))}
    ${kids.length ? H.card('My children', kids.map(kidCard).join('')) : ''}
    ${ME.role === 'Parent / guardian' && !kids.length ? H.card('My children', '<p class="sm mut" style="margin:6px 0 0">If your child (13–15) signs up, their approval request will show here. Under 13s don\'t need an account: you can follow their team from yours.</p>') : ''}
    <a class="btn g block" href="#me/edit">Edit profile</a>
    <button class="btn g block" id="mOut" style="margin-top:8px">Sign out</button>
    <button class="btn r block" id="mDel" style="margin-top:8px">Delete my account</button>
  </div>`;
  if($('#mCopy')) $('#mCopy').onclick = async () => { try { await navigator.clipboard.writeText(link); H.toast('Link copied') } catch(e){ $('#mLink').select() } };
  if($('#mShare')) $('#mShare').onclick = () => navigator.share({ title: 'Éanna Hub', text: `Can you approve my Éanna Hub account? Sign in with ${MYREQ ? MYREQ.parentEmail : 'your email'} and tap Approve.`, url: link }).catch(() => {});
  $('#mOut').onclick = () => H.S.signOut();
  $('#mDel').onclick = async () => { if(!confirm('Delete your account? Your profile goes, and your posts are removed. Results and stats are not affected.')) return; await deleteAccount(H.AUTH.uid, ME.uname); ME = null; H.toast('Account deleted'); location.hash = '#more' };
  wireKidCards();
};

async function deleteAccount(uid, un){
  const S = H.S;
  await Promise.all([S.del('users', uid), S.del('accountPrivate', uid), S.del('photoReqs', uid), S.del('parentReqs', uid), un ? S.del('usernames', un) : null].map(p => p && p.catch(() => {})));
}

/* ---------- parents ---------- */
async function myChildren(){
  if(!signedIn()) return [];
  try { return await H.S.list('parentReqs', [['parentEmail', '==', H.AUTH.email.toLowerCase()]]) } catch(e){ console.warn('children', e); return [] }
}
const kidCard = r => {
  const { esc } = H;
  const c = r.controls || {};
  const head = `<div class="row" style="gap:10px"><span class="ava" style="width:38px;height:38px;font-size:13px">${esc(initials(r.username))}</span><div class="f"><b>${esc(r.username)}</b><div class="sm mut">${esc(r.childName)}${r.team ? ' · ' + esc(r.team) : ''}</div></div>${r.status === 'approved' ? '<span class="pill p-ok">Approved</span>' : r.status === 'declined' ? '<span class="pill p-no">Declined</span>' : r.status === 'check' ? '<span class="pill p-warn">With a moderator</span>' : '<span class="pill p-warn">Waiting for you</span>'}</div>`;
  if(r.status === 'pending') return `<div class="kid" data-id="${esc(r.id)}" style="padding:10px 0;border-bottom:1px solid var(--line)">${head}<p class="sm" style="margin:8px 0">${esc(r.username)} wants to join the hub and says you're their parent or guardian.</p><div class="btns"><button class="btn" data-k="approve">Approve</button><button class="btn g" data-k="decline">Not my child</button></div></div>`;
  if(r.status === 'approved') return `<div class="kid" data-id="${esc(r.id)}" style="padding:10px 0;border-bottom:1px solid var(--line)">${head}
    <div class="trow"><span>Show their points publicly</span><button class="tog ${c.stats!==false?'on':''}" data-c="stats" aria-label="Show their points publicly"></button></div>
    <div class="trow"><span>Can answer the club's questions</span><button class="tog ${c.answer!==false?'on':''}" data-c="answer" aria-label="Can answer questions"></button></div>
    <div class="trow"><span>Notifications</span><button class="tog ${c.notify!==false?'on':''}" data-c="notify" aria-label="Notifications"></button></div>
    <button class="btn r sm" data-k="remove" style="margin-top:6px">Delete their account</button></div>`;
  return `<div style="padding:10px 0;border-bottom:1px solid var(--line)">${head}</div>`;
};
function wireKidCards(){
  document.querySelectorAll('.kid').forEach(el => el.addEventListener('click', async e => {
    const id = el.dataset.id, S = H.S;
    const tg = e.target.closest('.tog');
    if(tg){ tg.classList.toggle('on'); const r = await S.get('parentReqs', id); const controls = { ...(r.controls||{}), [tg.dataset.c]: tg.classList.contains('on') };
      try { await S.update('parentReqs', id, { controls }); H.toast('Saved') } catch(err){ tg.classList.toggle('on'); H.toast("Couldn't save", 1) } return }
    const b = e.target.closest('[data-k]'); if(!b) return;
    if(b.dataset.k === 'approve') return parentApprove(id);
    if(b.dataset.k === 'decline'){ if(!confirm("Say this isn't your child? The account stays switched off and a moderator is told.")) return;
      await S.update('parentReqs', id, { status: 'declined', decidedAt: nowIso(), decidedBy: H.AUTH.email }); H.toast('Thanks. A moderator will look at it.'); H.route() }
    if(b.dataset.k === 'remove'){ if(!confirm("Delete your child's account? This can't be undone.")) return;
      await S.update('parentReqs', id, { status: 'declined', removed: true, decidedAt: nowIso(), decidedBy: H.AUTH.email }); H.toast('Account switched off. A moderator removes it fully.'); H.route() }
  }));
}
async function parentApprove(id){
  const S = H.S;
  const patch = { status: 'approved', decidedAt: nowIso(), decidedBy: H.AUTH.email.toLowerCase() };
  try {
    if(S.mode === 'demo'){ const r = await S.get('parentReqs', id); if(!(await S.get('reglist', r.regKey))) throw Object.assign(new Error('not on the list'), { code: 'permission-denied' }) }
    await S.update('parentReqs', id, patch);       // the database only allows this if the club's registration list matches
    H.toast('Approved. Their account is switched on.');
  } catch(e){
    // Not on the registration list (or a typo): a moderator checks with the club instead
    try { await S.update('parentReqs', id, { status: 'check', checkNote: 'Parent tried to approve but the email and name were not on the registration list', decidedBy: H.AUTH.email.toLowerCase() }) } catch(_){}
    H.toast("Your email isn't on the club's registration list for this child, so a moderator will check with the club.", 1);
  }
  H.route();
}

// The page a child sends their parent
V.parent = async () => {
  const { setHead, $ } = H;
  setHead('Parent approval', 'Éanna Hub', '#more');
  if(!signedIn()){
    $('#view').innerHTML = `<div class="narrow"><div class="cd" style="text-align:center;padding:24px 16px"><img src="assets/crest.png" alt="" style="width:76px"><div class="h2">Approve your child's account</div><p class="mut">Sign in with the email you gave the club when you registered your child. You don't need to make a profile.</p><button class="btn block" id="ppIn">Continue with Google</button>${H.S.mode === 'demo' ? `<div class="row" style="gap:6px;margin-top:10px"><label class="fld f"><span>Demo: parent's test email</span><input id="ppDemo" autocomplete="off"></label><button class="btn g" id="ppDemoGo">Sign in</button></div>` : ''}</div></div>`;
    $('#ppIn').onclick = async () => { try { await H.S.signIn() } catch(e){ H.toast(e.code === 'popup-blocked' || e.code === 'closed' ? e.message : "Sign-in didn't finish: " + (e.code || e.message), 1) } };
    if($('#ppDemoGo')) $('#ppDemoGo').onclick = () => H.S.signInAs($('#ppDemo').value.trim().toLowerCase());
    return;
  }
  const kids = await myChildren();
  $('#view').innerHTML = `<div class="narrow">${kids.length ? H.card('Requests for ' + H.esc(H.AUTH.email), kids.map(kidCard).join('')) : `<div class="cd empty"><b>No requests for ${H.esc(H.AUTH.email)}</b>Ask your child which email they typed in. It needs to be the one the club has for you.</div>`}
    <div class="sm mut" style="margin-top:8px">You can come back here any time to change your child's settings or delete their account.</div></div>`;
  wireKidCards();
};

/* ---------- admin: accounts ---------- */
async function adminAccounts(nav, arg){
  const { esc, $, $$ } = H, S = H.S;
  $('#view').innerHTML = nav + '<div class="empty"><b>Loading…</b></div>';
  const [users, reqs, photos, reg, launch, members] = await Promise.all([S.list('users').catch(() => []), S.list('parentReqs').catch(() => []), S.list('photoReqs').catch(() => []), S.list('reglist').catch(() => []), S.get('settings', 'launch').catch(() => null), S.listMembers().catch(() => [])]);
  const bans = await S.list('bans').catch(() => []);
  const mutedTill = u => (u.mutedMs || 0) > Date.now() ? new Date(u.mutedMs) : null;
  const priv = {};
  // Waitlist: who's waiting, what they claimed, and what the club's own lists say about them
  const wl = users.filter(u => u.status === 'waitlist').sort((a,b) => (a.created||'').localeCompare(b.created||''));
  const wlOn = !!(launch && launch.waitlist);
  await Promise.all(wl.map(async u => { priv[u.id] = await S.get('accountPrivate', u.id).catch(() => null) }));
  const STAFFROLE = /coach|manager/i, CLUBROLE = /committee/i;
  const proof = u => {
    const email = ((priv[u.id] || {}).email || '').toLowerCase(); const m = members.find(x => (x.email||'').toLowerCase() === email);
    const out = [];
    if(STAFFROLE.test(u.role||'') || CLUBROLE.test(u.role||'')){
      const ok = m && (m.owner || (m.roles||[]).some(r => /coach|manager|committee|moderator/.test(r)));
      out.push(ok ? `<span class="pill p-ok">✓ On the club's staff list${(m.teams||[]).length ? ' · ' + esc(m.teams.join(', ')) : ''}</span>` : `<span class="pill p-warn">Says ${esc(u.role)} · not on the staff list</span>`);
    }
    if(u.age === '13-15'){ const r = reqs.find(x => x.id === u.id); out.push(r && r.status === 'approved' ? '<span class="pill p-ok">✓ Parent approved</span>' : `<span class="pill p-warn">Parent: ${esc(r ? r.status : 'not asked')}</span>`) }
    if(/parent/i.test(u.role||'')){ const onReg = reg.some(x => x.parentEmail === email); out.push(onReg ? '<span class="pill p-ok">✓ Parent on registration list</span>' : '<span class="pill p-nv">Not on registration list</span>') }
    return out.join(' ');
  };
  const wlCard = H.card(`Waitlist${wl.length ? ` · ${wl.length}` : ''}`, `<div class="row sp" style="margin:4px 0 8px"><span class="sm">${wlOn ? '<b>On:</b> new sign-ups wait here until you let them in.' : '<b>Off:</b> new sign-ups go straight in (13–15s still need a parent).'}</span><button class="btn ${wlOn?'g':''} sm" id="wlToggle">${wlOn ? 'Turn off' : 'Turn on'}</button></div>
    ${wl.length ? wl.map(u => `<div class="acc" data-w="${esc(u.id)}" style="padding:10px 0;border-bottom:1px solid var(--line)"><div class="row" style="gap:8px">${avatar(u, 32)}<div class="f"><b>${esc(u.username)}</b> <span class="sm mut">${esc((priv[u.id]||{}).fullName || '')}</span><div class="sm mut">${esc(u.kind==='supporter'?'Supporter':u.role||'')} · ${esc(u.age||'')} · joined ${esc((u.created||'').slice(0,10))}</div></div></div>
      <div class="row wrap" style="gap:5px;margin-top:6px">${proof(u)}</div>
      ${u.kind === 'supporter' ? '' : `<div class="sm" style="margin-top:6px">Teams (tick the right ones):</div><div class="row wrap" style="gap:6px;margin-top:4px">${(u.teamsPending||[]).map(t => `<label class="sm"><input type="checkbox" data-wt="${esc(t)}" checked> ${esc(t)}</label>`).join('') || '<span class="sm mut">No team picked</span>'}</div>`}
      ${STAFFROLE.test(u.role||'') ? '<div class="sm mut" style="margin-top:4px">Coach and manager tools come from Admin › Members, not from what they typed here.</div>' : ''}
      <div class="row" style="gap:6px;margin-top:8px"><button class="btn sm" data-a="wlIn">Let in</button><button class="btn g sm" data-a="wlNo">Remove</button></div></div>`).join('') : '<div class="empty sm">Nobody waiting.</div>'}`);

  const teamReqs = users.filter(u => (u.teamsPending||[]).length && u.status !== 'frozen' && u.status !== 'waitlist');
  const checks = reqs.filter(r => r.status === 'check' || r.status === 'declined' && !r.closed);
  const q = (arg || '').toLowerCase();
  const list = users.filter(u => !q || (u.username||'').toLowerCase().includes(q)).sort((a,b) => (b.created||'').localeCompare(a.created||''));
  $('#view').innerHTML = nav + `
    <div class="cards"><div>
      ${wlCard}
      ${H.card(`Parent approvals to check${checks.length?` · ${checks.length}`:''}`, checks.length ? checks.map(r => `<div class="acc" data-r="${esc(r.id)}" style="padding:9px 0;border-bottom:1px solid var(--line)"><div class="row sp"><b>${esc(r.username)}</b><span class="pill ${r.status==='declined'?'p-no':'p-warn'}">${r.status==='declined'?(r.removed?'Parent deleted':'Parent said no'):'Not on list'}</span></div><div class="sm mut">${esc(r.childName)} · ${esc(r.team||'no team')} · parent ${esc(r.parentEmail)}</div>${r.checkNote?`<div class="sm" style="margin-top:3px">${esc(r.checkNote)}</div>`:''}<div class="btns" style="margin-top:6px">${r.status==='check'?'<button class="btn sm" data-a="okParent">Confirmed with the club</button><button class="btn g sm" data-a="noParent">Decline</button>':'<button class="btn r sm" data-a="delKid">Remove account</button><button class="btn g sm" data-a="closeReq">Keep, mark checked</button>'}</div></div>`).join('') : '<div class="sm mut" style="padding:6px 0">Nothing to check. Parents on the registration list approve on their own.</div>')}
      ${H.card(`Teams to confirm${teamReqs.length?` · ${teamReqs.length}`:''}`, teamReqs.length ? teamReqs.map(u => `<div class="acc" data-u="${esc(u.id)}" style="padding:9px 0;border-bottom:1px solid var(--line)"><div class="row" style="gap:8px">${avatar(u, 32)}<div class="f"><b>${esc(u.username)}</b><div class="sm mut">${esc(u.role||'')} · ${esc(u.age||'')}</div></div></div><div class="row wrap" style="gap:5px;margin-top:6px">${u.teamsPending.map(t => `<span class="pill p-nv">${esc(t)} <button data-a="okTeam" data-t="${esc(t)}" style="color:var(--ok);font-weight:900;margin-left:4px" aria-label="Confirm ${esc(t)}">✓</button><button data-a="noTeam" data-t="${esc(t)}" style="color:var(--no);font-weight:900;margin-left:2px" aria-label="Decline ${esc(t)}">✕</button></span>`).join('')}</div></div>`).join('') : '<div class="sm mut" style="padding:6px 0">No team requests.</div>')}
      ${H.card(`Profile photos${photos.length?` · ${photos.length}`:''}`, photos.length ? `<div class="row wrap" style="gap:12px">${photos.map(p => `<div class="acc" data-p="${esc(p.id)}" style="text-align:center"><img src="${safeSrc(p.data)}" alt="" style="width:84px;height:84px;border-radius:50%;object-fit:cover;display:block;margin:0 auto 4px"><div class="sm"><b>${esc(p.username||'')}</b></div><div class="row" style="gap:4px;justify-content:center;margin-top:4px"><button class="btn sm" data-a="okPhoto">Approve</button><button class="btn g sm" data-a="noPhoto">Remove</button></div></div>`).join('')}</div>` : '<div class="sm mut" style="padding:6px 0">No photos waiting. Photos are for over-18s only.</div>')}
    </div><div>
      ${H.card(`Registration list · ${reg.length} children`, `<p class="sm" style="margin:6px 0">Paste the club's registration list, one child per line: <b>child's full name, team, parent's email</b>. Only moderators can see it. Parents on the list can approve their 13–15-year-old on their own.</p>
        <label class="fld"><span>Child name, team, parent email</span><textarea id="rgTxt" rows="6" placeholder="Ciara Byrne, U16 Girls, mary.byrne@gmail.com"></textarea></label>
        <div class="row" style="gap:6px;margin-top:8px"><button class="btn sm" id="rgAdd">Add to the list</button><button class="btn g sm" id="rgClear" ${reg.length?'':'disabled'}>Clear the whole list</button></div>
        ${reg.length ? `<details style="margin-top:8px"><summary class="sm" style="cursor:pointer">Show the list</summary><div class="tscroll"><table class="bx"><tbody>${reg.slice(0,300).map(x => `<tr><td>${esc(x.child)}</td><td class="sm mut">${esc(x.team||'')}</td><td class="sm mut">${esc(x.parentEmail)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}`)}
      ${H.card(`Accounts · ${users.length}`, `<label class="fld"><span>Search usernames</span><input id="acQ" value="${esc(arg||'')}"></label>${list.slice(0,60).map(u => `<div class="acc" data-u="${esc(u.id)}" style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="row" style="gap:8px">${avatar(u, 30)}<div class="f"><b>${esc(u.username)}</b> ${u.status==='frozen'?'<span class="pill p-no">Paused</span>':u.status==='pending-parent'?'<span class="pill p-warn">Needs parent</span>':''}${mutedTill(u)?` <span class="pill p-warn">Muted till ${esc(mutedTill(u).toLocaleDateString('en-IE',{day:'numeric',month:'short'}))}</span>`:''}<div class="sm mut">${esc(u.kind==='supporter'?'Supporter':u.role||'')} · ${esc(u.age||'')} · ${esc((u.teams||[]).join(', ')||'no teams')}</div></div>${mutedTill(u)?'<button class="btn g sm" data-a="unmute">Unmute</button>':'<button class="btn g sm" data-a="mute">Mute 7 days</button>'}<button class="btn g sm" data-a="${u.status==='frozen'?'unfreeze':'freeze'}">${u.status==='frozen'?'Unpause':'Pause'}</button>${u.photo?'<button class="btn g sm" data-a="clearPhoto" title="Remove photo">✕ photo</button>':''}<button class="btn g sm" data-a="ban" style="color:var(--no)">Ban</button></div></div>`).join('') || '<div class="sm mut" style="padding:6px 0">No accounts yet.</div>'}`)}
      ${bans.length ? H.card(`Banned · ${bans.length}`, `<p class="sm mut" style="margin:0 0 6px">These Google accounts can't sign up again. Unban to let them back.</p>${bans.map(b => `<div class="acc" data-b="${esc(b.id)}" style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="row" style="gap:8px"><div class="f"><b>${esc(b.username||'(no name)')}</b><div class="sm mut">Banned ${esc((b.at||'').slice(0,10))}${b.by?' by '+esc(b.by):''}${b.reason?' · '+esc(b.reason):''}</div></div><button class="btn g sm" data-a="unban">Unban</button></div></div>`).join('')}`) : ''}
    </div></div>`;
  $('#wlToggle').onclick = async () => { await S.set('settings', 'launch', { waitlist: !wlOn, by: H.AUTH.email, at: nowIso() }); await logMod(wlOn ? 'Waitlist off' : 'Waitlist on', 'sign-ups'); H.route() };
  $('#acQ').onchange = e => { location.hash = '#admin/accounts/' + encodeURIComponent(e.target.value) };
  $('#rgAdd').onclick = async () => {
    const rows = $('#rgTxt').value.split('\n').map(l => l.split(',').map(x => x.trim())).filter(r => r.length >= 3 && r[0] && /\S+@\S+\.\S+/.test(r[r.length-1]));
    if(!rows.length) return H.toast('Use: child name, team, parent email (one per line)', 1);
    for(const r of rows){ const email = r[r.length-1].toLowerCase(), child = r[0], team = r.slice(1, -1).join(', '); await S.set('reglist', regKeyOf(email, child), { child, team, parentEmail: email, added: nowIso() }) }
    await logMod('Registration list', `${rows.length} children added`); H.toast(`${rows.length} added`); H.route();
  };
  $('#rgClear').onclick = async () => { if(!confirm('Clear the whole registration list? Do this at the start of a new season, then paste the new list.')) return; for(const x of reg) await S.del('reglist', x.id); await logMod('Registration list', 'cleared'); H.route() };
  $$('#view .acc').forEach(el => el.addEventListener('click', async e => {
    const b = e.target.closest('[data-a]'); if(!b) return; const a = b.dataset.a; b.disabled = true;
    try {
      if(el.dataset.r){ const r = reqs.find(x => x.id === el.dataset.r);
        if(a === 'okParent'){ await S.update('parentReqs', r.id, { status:'approved', decidedBy: 'moderator: ' + (H.AUTH.name || H.AUTH.email), decidedAt: nowIso() }); await logMod('Parent approval confirmed', r.username, 'checked with the club') }
        if(a === 'noParent'){ await S.update('parentReqs', r.id, { status:'declined', closed:true }); await logMod('Parent approval declined', r.username) }
        if(a === 'closeReq'){ await S.update('parentReqs', r.id, { closed:true }); await logMod('Checked', r.username) }
        if(a === 'delKid'){ if(!confirm(`Remove ${r.username}'s account?`)) return; const u = users.find(x => x.id === r.id); await deleteAccount(r.id, u && u.uname); await logMod('Account removed', r.username, 'parent request') } }
      if(el.dataset.u){ const u = users.find(x => x.id === el.dataset.u);
        if(a === 'okTeam' || a === 'noTeam'){ const t = b.dataset.t; const patch = { teamsPending: (u.teamsPending||[]).filter(x => x !== t) }; if(a === 'okTeam') patch.teams = [...new Set([...(u.teams||[]), t])]; await S.update('users', u.id, patch); await logMod(a === 'okTeam' ? 'Team confirmed' : 'Team declined', u.username, t) }
        if(a === 'freeze' || a === 'unfreeze'){ await S.update('users', u.id, { status: a === 'freeze' ? 'frozen' : (u.age === '13-15' ? 'pending-parent' : 'active') }); await logMod(a === 'freeze' ? 'Account paused' : 'Account unpaused', u.username) }
        if(a === 'clearPhoto'){ await S.update('users', u.id, { photo: '' }); await logMod('Photo removed', u.username) }
        if(a === 'mute'){ const ms = Date.now() + 7*864e5; await S.update('users', u.id, { mutedUntil: new Date(ms).toISOString(), mutedMs: ms }); await logMod('Muted 7 days', u.username, 'from Accounts'); await S.add('notes', { to: u.id, text: "You've been muted for 7 days for breaking the community rules.", link: '#me', at: nowIso(), read: false, pushed: false }).catch(() => {}) }
        if(a === 'unmute'){ await S.update('users', u.id, { mutedUntil: '', mutedMs: 0 }); await logMod('Unmuted', u.username); await S.add('notes', { to: u.id, text: "You've been unmuted. You can post and answer again.", link: '#me', at: nowIso(), read: false, pushed: false }).catch(() => {}) }
        if(a === 'ban'){ const reason = prompt(`Ban ${u.username}? Their account is deleted and that Google account can't sign up again. Their posts stay up (hide them in Moderation).\n\nReason (only moderators see it):`); if(reason === null) return;
          await S.set('bans', u.id, { username: u.username || '', uname: u.uname || '', reason: reason.slice(0, 200), by: H.AUTH.name || H.AUTH.email, at: nowIso() });
          await deleteAccount(u.id, u.uname); await logMod('Banned', u.username, reason.slice(0, 60)) } }
      if(el.dataset.b){ const b0 = bans.find(x => x.id === el.dataset.b);
        if(a === 'unban'){ if(!confirm(`Unban ${b0.username || 'this account'}? They can sign up again as a new account.`)) return; await S.del('bans', b0.id); await logMod('Unbanned', b0.username || b0.id) } }
      if(el.dataset.w){ const u = users.find(x => x.id === el.dataset.w);
        if(a === 'wlIn'){ const keep = [...el.querySelectorAll('[data-wt]')].filter(c => c.checked).map(c => c.dataset.wt); const r = reqs.find(x => x.id === u.id);
          const status = u.age === '13-15' && !(r && r.status === 'approved') ? 'pending-parent' : 'active';
          await S.update('users', u.id, { status, teams: [...new Set([...(u.teams||[]), ...keep])], teamsPending: [] });
          await S.add('notes', { to: u.id, text: status === 'active' ? "You're in! Welcome to the Éanna Hub." : "You're off the waitlist. Your parent still needs to approve your account.", link: '#me', at: nowIso(), read: false, pushed: false }).catch(() => {});
          await logMod('Let in from waitlist', u.username, keep.join(', ')) }
        if(a === 'wlNo'){ if(!confirm(`Remove ${u.username} from the waitlist and delete the account?`)) return; await deleteAccount(u.id, u.uname); await logMod('Removed from waitlist', u.username) } }
      if(el.dataset.p){ const p = photos.find(x => x.id === el.dataset.p);
        if(a === 'okPhoto'){ await S.update('users', p.id, { photo: p.data }); await logMod('Photo approved', p.username) } else await logMod('Photo removed', p.username);
        await S.del('photoReqs', p.id) }
      H.toast('Done'); H.route();
    } catch(err){ console.error(err); b.disabled = false; H.toast("Couldn't do that: " + (err.code || err.message), 1) }
  }));
}

/* ---------- plug in ---------- */
// While someone is on the waitlist the members' areas stay closed: they see public results/fixtures/teams and this card
const CLOSED = ['club', 'notes', 'rooms', 'room', 'event', 'pack', 'dash', 'q', 'ask', 'post', 'squad'];
async function gate(r){
  if(!CLOSED.includes(r) || accountState() !== 'waitlist') return false;
  const { esc, setHead, $ } = H;
  setHead("You're on the waitlist", 'Éanna Hub', '#home');
  $('#view').innerHTML = `<div class="narrow"><div class="cd" style="border-left:4px solid var(--purple)"><b>Thanks for signing up, ${esc(ME.username)}!</b>
    <p class="sm" style="margin:8px 0">The hub is opening team by team. A moderator checks your details first, then lets you in and you get a notification. Team chats, training, news and the community open up then.</p>
    ${H.card('What you told us', [['Role', ME.kind === 'supporter' ? 'Supporter' : ME.role], ['Age', ME.age], ['Teams', (ME.teamsPending||[]).join(', ') || '—']].map(r => `<div class="row sp sm" style="padding:5px 0;border-bottom:1px solid var(--line)"><span class="mut">${esc(r[0])}</span><b>${esc(r[1]||'—')}</b></div>`).join(''))}
    <div class="row wrap" style="gap:8px;margin-top:10px"><a class="btn sm" href="#me/edit">Fix my details</a><a class="btn g sm" href="#results">Results</a><a class="btn g sm" href="#fixtures">Fixtures</a></div></div></div>`;
  return true;
}

PLUG.push({
  routes: ['join', 'me', 'parent'], gate,
  async start(){ H = window.Hub; Object.assign(H.V, V); await loadMe();
    // "More" gets an account card at the top
    const more = H.V.more;
    H.V.more = () => { more(); const st = accountState();
      const html = !signedIn() || !ME ? `<a class="cd row" href="#join" style="text-decoration:none;color:inherit;border:1.5px dashed rgba(91,71,153,.45)"><span class="ball">＋</span><div class="f"><b>Join the hub</b><div class="sm mut">Players 13+, parents, coaches and supporters. Make a profile, follow your teams and join the community.</div></div><span class="mut">›</span></a>`
        : `<a class="cd row" href="#me" style="text-decoration:none;color:inherit">${avatar(ME, 38)}<div class="f"><b>${H.esc(ME.username)}</b><div class="sm mut">${st === 'waiting' ? 'Waiting for your parent to approve' : st === 'frozen' ? 'Account paused' : 'My account'}</div></div><span class="mut">›</span></a>`;
      H.$('#view').insertAdjacentHTML('afterbegin', html) };
  },
  async onAuth(){ if(H) await loadMe() },
  adminTabs(){ return [['accounts', 'Accounts', 'accounts', adminAccounts]] }
});
window.HubAccounts = { get me(){ return ME }, get state(){ return accountState() }, get req(){ return MYREQ }, avatar, badgeRow, loadMe, logMod, initials, nowIso,
  // can post / answer: an active account (13–15s once a parent approves; parents can switch answering off)
  canTalk(){ return accountState() === 'active' && !(ME && ME.mutedUntil && ME.mutedUntil > nowIso()) && !(MYREQ && MYREQ.controls && MYREQ.controls.answer === false) },
  isU18(){ return !!ME && ME.age !== '18+' } };
})();
