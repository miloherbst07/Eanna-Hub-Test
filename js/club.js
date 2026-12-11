// Éanna Hub: the Club tab (news, community, events, game days, newsletter), notification bell, staff rooms,
// events, game day pages, committee dashboard, weekly content pack, and the installable-app bits.
//
//  rooms/{id}      { name, roles:[roleId], emails:[...], created }      made by the owner; only room members see it
//  msgs/{id}       { room, uid, name, text, at }
//  events/{id}     { title, kind, date, time, end, venue, desc, link, shifts:[{label,need}], created, by }
//  rsvps/{ev_uid}  { event, uid, name }          "I'm going"
//  signups/{ev_i_uid} { event, shift, uid, name } volunteer slots
//  gameday/{key}   { key, team, meet, kit, tickets, info, parking, by, at }   coaches/managers of that team
//  notes/{id}      { to, text, link, at, read, pushed }   pushed:false = waiting for the phone sender
//  pushSubs/{uid_hash} { uid, email, sub (JSON), news, ua, at }  one per phone that turned notifications on
(function(){
'use strict';
const PLUG = window.HubPlugins = window.HubPlugins || [];
const SEC = window.HubSections = window.HubSections || {};
let H, A;
const SUBS = [['news','News'],['community','Community'],['events','Events'],['gameday','Game days'],['newsletter','Newsletter']];
const ago = iso => { const m = (Date.now() - new Date(iso)) / 60000; return m < 1 ? 'just now' : m < 60 ? `${Math.floor(m)}m ago` : m < 1440 ? `${Math.floor(m/60)}h ago` : `${Math.floor(m/1440)}d ago` };
const fmtD = d => H.fmtDate(d, { weekday:'short', day:'numeric', month:'short' });
const addDays = (d, n) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0,10) };
const monday = d => { const x = new Date(d + 'T12:00'); const k = (x.getDay() + 6) % 7; x.setDate(x.getDate() - k); return x.toISOString().slice(0,10) };
const safe = k => encodeURIComponent(k).replace(/\./g, '%2E');
let roomTimer = null;
window.addEventListener('hashchange', () => { if(roomTimer && !location.hash.startsWith('#room/')){ roomTimer(); roomTimer = null } });

/* ---------- Club tab ---------- */
async function viewClub(sub, arg){
  const { $, setHead, esc } = H;
  sub = SUBS.some(s => s[0] === sub) ? sub : H.lsGet('eanna-hub-club', 'news');
  H.lsSet('eanna-hub-club', sub);
  setHead('Club', 'News · community · events');
  const staff = [];
  if(H.AUTH.email){ const rooms = await myRooms().catch(() => []); if(rooms.length) staff.push(`<a class="chipl" href="#rooms">💬 Staff rooms</a>`) }
  for(const t of ((A && A.me && A.me.teams) || [])) staff.push(`<a class="chipl" href="#squad/${encodeURIComponent(t)}">🏀 ${esc(t)}</a>`);
  if(H.can('dashboard')) staff.push('<a class="chipl" href="#dash">📊 Dashboard</a>');
  if(H.can('carousel')) staff.push('<a class="chipl" href="#pack">📦 Content pack</a>');
  if(H.can('moderate')) staff.push('<a class="chipl" href="#admin/moderation">🛡 Moderation</a>');
  $('#view').innerHTML = `<nav class="atabs clubnav">${SUBS.map(([k,l]) => `<a href="#club/${k}" class="${k===sub?'on':''}">${l}</a>`).join('')}</nav>${staff.length ? `<div class="row wrap" style="gap:6px;margin-bottom:10px">${staff.join('')}</div>` : ''}<div id="clubBody"></div>`;
  const el = $('#clubBody');
  try { await (SEC[sub] || SEC.news)(el, arg) } catch(e){ console.error(e); el.innerHTML = `<div class="empty"><b>Something went wrong</b>${esc(e.message)}</div>` }
}

/* ---------- notification bell ---------- */
let bellN = 0, bellAt = 0;
async function bellCount(){
  if(!H.AUTH.uid) return 0;
  if(Date.now() - bellAt < 45000) return bellN;
  bellAt = Date.now();
  const notes = await H.S.list('notes', [['to','==',H.AUTH.uid]]).catch(() => []);
  let n = notes.filter(x => !x.read).length;
  const kids = await H.S.list('parentReqs', [['parentEmail','==',H.AUTH.email.toLowerCase()]]).catch(() => []);
  n += kids.filter(k => k.status === 'pending').length;
  if(H.can('moderate')){ const [p, a, i, r] = await Promise.all(['posts','answers'].map(c => H.S.list(c, [['status','==','pending']]).catch(() => [])).concat([H.S.list('inbox', [['status','==','sent']]).catch(() => []), H.S.list('reports', [['status','==','open']]).catch(() => [])])); n += p.length + a.length + i.length + r.length }
  bellN = n; return n;
}
function head(el){
  if(!H || !H.AUTH.email || el.querySelector('.bell')) return;
  el.insertAdjacentHTML('beforeend', `<a class="bell" href="#notes" aria-label="Notifications"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4"/></svg><i hidden></i></a>`);
  bellCount().then(n => { const i = el.querySelector('.bell i'); if(i && n){ i.hidden = false; i.textContent = n > 99 ? '99+' : n } });
}
async function viewNotes(){
  const { $, esc, setHead } = H;
  setHead('Notifications', 'Éanna Hub', '#club');
  if(!H.AUTH.email){ location.hash = '#join'; return }
  const notes = (await H.S.list('notes', [['to','==',H.AUTH.uid]]).catch(() => [])).sort((a,b) => (b.at||'').localeCompare(a.at||'')).slice(0, 60);
  const kids = (await H.S.list('parentReqs', [['parentEmail','==',H.AUTH.email.toLowerCase()]]).catch(() => [])).filter(k => k.status === 'pending');
  let modN = 0; if(H.can('moderate')){ bellAt = 0; modN = Math.max(0, (await bellCount()) - notes.filter(x => !x.read).length - kids.length) }
  $('#view').innerHTML = `<div class="narrow">
    ${kids.map(k => `<a class="cd row" href="#parent" style="text-decoration:none;color:inherit;border-left:4px solid var(--orange)"><span class="ball">✓</span><div class="f"><b>${esc(k.username)} wants your approval</b><div class="sm mut">Your child asked to join the hub</div></div><span class="mut">›</span></a>`).join('')}
    ${modN ? `<a class="cd row" href="#admin/moderation" style="text-decoration:none;color:inherit;border-left:4px solid var(--purple)"><span class="ball">🛡</span><div class="f"><b>${modN} waiting in Moderation</b><div class="sm mut">Posts, answers, reports and messages</div></div><span class="mut">›</span></a>` : ''}
    ${notes.map(n => `<a class="cd row" href="${esc(safeHref(n.link || '#club'))}" style="text-decoration:none;color:inherit;${n.read ? 'opacity:.65' : ''}"><span class="ava" style="width:30px;height:30px;font-size:12px">🔔</span><div class="f"><b>${esc(n.text)}</b><div class="sm mut">${ago(n.at)}</div></div>${n.read ? '' : '<span class="pill p-or">New</span>'}</a>`).join('') || (kids.length || modN ? '' : '<div class="cd empty"><b>No notifications</b>Replies from moderators, approvals and club news show here.</div>')}
    <div id="pushCard"></div>
  </div>`;
  for(const n of notes.filter(n => !n.read)) H.S.update('notes', n.id, { read: true }).catch(() => {});
  bellAt = 0;
  pushCard($('#pushCard'));
}
/* ---------- phone notifications (Web Push) ---------- */
const b64u = s => { const p = '='.repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)) };
const pushOk = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
async function subId(sub){ const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sub.endpoint)); return H.AUTH.uid + '_' + [...new Uint8Array(h)].slice(0, 6).map(b => b.toString(16).padStart(2, '0')).join('') }
async function mySub(){ if(!pushOk()) return null; const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if(!sub) return null; const id = await subId(sub); const doc = await H.S.get('pushSubs', id).catch(() => null); return { reg, sub, id, doc } }
async function pushOn(news){
  if(H.S.mode === 'demo') throw new Error('Demo mode: phone notifications only work on the real hub.');
  const key = (window.HUB_CONFIG || {}).pushKey; if(!key) throw new Error('Phone notifications aren\'t set up yet.');
  if(await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked. Allow them for the hub in your phone or browser settings.');
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) });
  const id = await subId(sub);
  await H.S.set('pushSubs', id, { uid: H.AUTH.uid, email: (H.AUTH.email||'').toLowerCase(), sub: JSON.stringify(sub), news: news !== false, ua: (isIOS() ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'Computer'), at: A.nowIso() });
}
async function pushOff(){ const m = await mySub(); if(!m) return; await H.S.del('pushSubs', m.id).catch(() => {}); await m.sub.unsubscribe().catch(() => {}) }
async function pushCard(el){
  if(!el) return;
  const { esc } = H;
  const draw = async () => {
    let body;
    if(!pushOk()) body = isIOS() && !standalone()
      ? '<p class="sm" style="margin:6px 0">On iPhone, add the hub to your Home Screen first: tap <b>Share</b> › <b>Add to Home Screen</b>, open the hub from there and sign in. Then come back here to turn notifications on.</p>'
      : '<p class="sm" style="margin:6px 0">This browser can\'t get phone notifications. Try Chrome on Android, or the hub on your iPhone Home Screen.</p>';
    else {
      const m = await mySub().catch(() => null);
      const on = m && m.doc && Notification.permission === 'granted';
      body = on
        ? `<p class="sm" style="margin:6px 0">✓ On for this ${esc(m.doc.ua === 'Computer' ? 'computer' : 'phone')}. You'll get replies, approvals and your teams' news, even when the hub is closed.</p>
           <div class="trow"><span>Club news, community posts and events</span><button class="tog ${m.doc.news !== false ? 'on' : ''}" id="pNews" aria-label="Club news"></button></div>
           <button class="btn sm" id="pOff" style="margin-top:8px">Turn off on this ${m.doc.ua === 'Computer' ? 'computer' : 'phone'}</button>`
        : `<p class="sm" style="margin:6px 0">Get a buzz when a moderator replies, your post goes live, or there's news for your teams. Works even when the hub is closed.</p><button class="btn g sm" id="pOn">Turn on phone notifications</button>`;
    }
    el.innerHTML = H.card('Phone notifications', body);
    const q = s => el.querySelector(s);
    if(q('#pOn')) q('#pOn').onclick = async () => { q('#pOn').disabled = true; try { await pushOn(true); H.toast('Phone notifications on'); } catch(e){ H.toast(e.message || 'Couldn\'t turn them on', 1) } draw() };
    if(q('#pOff')) q('#pOff').onclick = async () => { await pushOff(); H.toast('Phone notifications off'); draw() };
    if(q('#pNews')) q('#pNews').onclick = async () => { const m = await mySub(); if(!m || !m.doc) return; const v = !(m.doc.news !== false); await H.S.update('pushSubs', m.id, { news: v }).catch(() => {}); q('#pNews').classList.toggle('on', v) };
  };
  draw();
}

// light "push": while the hub is open, show a phone notification for anything new
async function pollNew(){
  if(!H || !H.AUTH.uid || !('Notification' in window) || Notification.permission !== 'granted') return;
  const seen = H.lsGet('eanna-hub-notified', []);
  const notes = (await H.S.list('notes', [['to','==',H.AUTH.uid], ['read','==',false]]).catch(() => [])).filter(n => !seen.includes(n.id));
  for(const n of notes){ try { const reg = await navigator.serviceWorker?.getRegistration(); const o = { body: n.text, icon: 'assets/icon-192.png', tag: 'n-' + n.id, data: { link: n.link } }; reg ? reg.showNotification('Éanna Hub', o) : new Notification('Éanna Hub', o) } catch(e){} seen.push(n.id) }
  H.lsSet('eanna-hub-notified', seen.slice(-200));
}

/* ---------- staff rooms ---------- */
async function myRooms(){
  const rooms = await H.S.list('rooms').catch(() => []);
  if(H.AUTH.owner) return rooms;
  const me = (H.AUTH.email||'').toLowerCase(), roles = H.AUTH.roles || [];
  return rooms.filter(r => (r.emails||[]).includes(me) || (r.roles||[]).some(x => roles.includes(x)));
}
async function viewRooms(){
  const { $, esc, setHead } = H;
  setHead('Staff rooms', 'Only room members see these', '#club');
  if(!H.AUTH.email){ location.hash = '#join'; return }
  const rooms = await myRooms();
  const roles = H.AUTH.owner ? await H.S.getRoles().catch(() => ({})) : {};
  $('#view').innerHTML = `<div class="narrow">${rooms.map(r => `<a class="cd row" href="#room/${encodeURIComponent(r.id)}" style="text-decoration:none;color:inherit"><span class="ball">💬</span><div class="f"><b>${esc(r.name)}</b><div class="sm mut">${[...(r.roles||[]).map(x => (roles[x]||{}).name || x), ...(r.emails||[])].map(esc).join(', ') || 'Owner only'}</div></div><span class="mut">›</span></a>`).join('') || '<div class="cd empty"><b>No rooms for you yet</b>The club owner creates rooms for coaches, managers, the committee and moderators.</div>'}
    ${H.AUTH.owner ? `<div class="cd" style="display:grid;gap:8px"><div class="lbl">New room (owner only)</div><label class="fld"><span>Room name</span><input id="rmName" maxlength="40" placeholder="e.g. Coaches"></label>
      <div class="lbl">Who's in it (by role)</div><div class="chips" id="rmRoles">${Object.entries(roles).map(([k,v]) => `<button type="button" data-v="${esc(k)}">${esc(v.name)}</button>`).join('')}</div>
      <label class="fld"><span>Plus these emails (comma separated, optional)</span><input id="rmEm"></label><button class="btn sm" id="rmGo" style="justify-self:start">Create room</button></div>` : ''}</div>`;
  if($('#rmGo')){
    $('#rmRoles').onclick = e => { const b = e.target.closest('button'); if(b) b.classList.toggle('on') };
    $('#rmGo').onclick = async () => { const name = $('#rmName').value.trim(); if(!name) return H.toast('Name the room', 1);
      await H.S.add('rooms', { name, roles: [...document.querySelectorAll('#rmRoles button.on')].map(b => b.dataset.v), emails: $('#rmEm').value.split(',').map(x => x.trim().toLowerCase()).filter(x => x.includes('@')), created: A.nowIso() }); H.toast('Room created'); viewRooms() };
  }
}
async function viewRoom(id){
  const { $, esc, setHead } = H;
  const room = await H.S.get('rooms', id).catch(() => null);
  setHead(room ? room.name : 'Room', 'Staff room', '#rooms');
  if(!room){ $('#view').innerHTML = '<div class="empty"><b>Room not found</b>Or you\'re not in it.</div>'; return }
  $('#view').innerHTML = `<div class="narrow"><div class="cd chat" id="chat"></div><div class="row" style="gap:6px;position:sticky;bottom:calc(70px + env(safe-area-inset-bottom,0px));background:var(--bg);padding:6px 0"><label class="fld f"><span>Message ${esc(room.name)}</span><input id="msgIn" maxlength="1000" autocomplete="off"></label><button class="btn" id="msgGo" aria-label="Send">↑</button></div>
    ${H.AUTH.owner ? '<button class="btn r sm" id="rmDel" style="margin-top:10px">Delete this room</button>' : ''}</div>`;
  const draw = async (got) => { const ms = (got || await H.S.list('msgs', [['room','==',id]]).catch(() => [])).sort((a,b) => (a.at||'').localeCompare(b.at||'')).slice(-150);
    const box = $('#chat'); if(!box) return; const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
    box.innerHTML = ms.map(m => `<div class="bub ${m.uid === H.AUTH.uid ? 'me' : ''}"><b>${esc(m.name)}</b><span>${esc(m.text)}</span><small>${new Date(m.at).toLocaleString('en-IE',{weekday:'short',hour:'2-digit',minute:'2-digit'})}</small></div>`).join('') || '<div class="sm mut" style="text-align:center;padding:20px">No messages yet. Say hello.</div>';
    if(atEnd) box.scrollTop = box.scrollHeight };
  await draw(); $('#chat').scrollTop = 1e6;
  if(roomTimer) roomTimer(); roomTimer = H.S.live('msgs', [['room','==',id]], ms => draw(ms));
  const send = async () => { const t = $('#msgIn').value.trim(); if(!t) return; $('#msgIn').value = '';
    try { await H.S.add('msgs', { room: id, uid: H.AUTH.uid, name: (A.me && A.me.username) || H.AUTH.name || H.AUTH.email.split('@')[0], text: t, at: A.nowIso() }); await draw(); $('#chat').scrollTop = 1e6 } catch(e){ H.toast("Couldn't send: " + (e.code||e.message), 1) } };
  $('#msgGo').onclick = send; $('#msgIn').onkeydown = e => { if(e.key === 'Enter') send() };
  if($('#rmDel')) $('#rmDel').onclick = async () => { if(!confirm('Delete this room and its messages?')) return; for(const m of await H.S.list('msgs', [['room','==',id]]).catch(() => [])) await H.S.del('msgs', m.id).catch(() => {}); await H.S.del('rooms', id); location.hash = '#rooms' };
}

/* ---------- events ---------- */
SEC.events = async (el, arg) => {
  const { esc } = H;
  if(arg === 'new' || (arg || '').startsWith('edit:')) return eventForm(el, arg === 'new' ? null : arg.slice(5));
  const evs = (await H.S.list('events').catch(() => [])).filter(e => (e.end || e.date) >= H.TODAY).sort((a,b) => (a.date + (a.time||'')).localeCompare(b.date + (b.time||'')));
  el.innerHTML = `${H.can('events') ? '<a class="btn or block" href="#club/events/new" style="margin-bottom:10px">＋ New event</a>' : ''}
    <div class="feedcol">${evs.map(e => `<a class="cd row" href="#event/${encodeURIComponent(e.id)}" style="text-decoration:none;color:inherit;align-items:flex-start"><span class="evd"><b>${new Date(e.date+'T12:00').getDate()}</b>${new Date(e.date+'T12:00').toLocaleDateString('en-IE',{month:'short'})}</span><div class="f"><span class="pill p-pu">${esc(e.kind||'Event')}</span><b style="display:block;margin-top:3px">${esc(e.title)}</b><div class="sm mut">${fmtD(e.date)}${e.time ? ' · ' + esc(e.time) : ''}${e.venue ? ' · ' + esc(e.venue) : ''}</div></div><span class="mut">›</span></a>`).join('') || '<div class="cd empty"><b>No events coming up</b>Camps, socials, fundraisers and meetings will show here.</div>'}</div>`;
};
async function eventForm(el, id){
  const { $, esc } = H;
  if(!H.can('events')){ el.innerHTML = '<div class="cd empty"><b>The committee adds events</b></div>'; return }
  const e = id ? await H.S.get('events', id) : {};
  el.innerHTML = `<div class="narrow"><div class="cd" style="display:grid;gap:8px">
    <label class="fld"><span>Title</span><input id="eT" value="${esc(e.title||'')}" maxlength="80"></label>
    <label class="fld"><span>Type</span><select id="eK">${['Camp','Social','Fundraiser','Meeting','Training','Other'].map(k => `<option ${e.kind===k?'selected':''}>${k}</option>`).join('')}</select></label>
    <div class="grid2"><label class="fld"><span>Date</span><input id="eD" type="date" value="${esc(e.date||'')}"></label><label class="fld"><span>Ends (optional)</span><input id="eE" type="date" value="${esc(e.end||'')}"></label></div>
    <div class="grid2"><label class="fld"><span>Time</span><input id="eTm" value="${esc(e.time||'')}" placeholder="10:00–13:00"></label><label class="fld"><span>Venue</span><input id="eV" value="${esc(e.venue||'')}"></label></div>
    <label class="fld"><span>Details</span><textarea id="eDs" rows="5">${esc(e.desc||'')}</textarea></label>
    <label class="fld"><span>Booking or ticket link (e.g. ClubZap, optional)</span><input id="eL" type="url" value="${esc(e.link||'')}" placeholder="https://eannabasketball.clubzap.com/…"></label>
    <label class="fld"><span>Volunteer slots, one per line as "Slot name, people needed" (optional)</span><textarea id="eS" rows="3" placeholder="Registration desk, 2">${esc((e.shifts||[]).map(s => s.label + ', ' + s.need).join('\n'))}</textarea></label>
    <button class="btn or block" id="eGo">${id ? 'Save event' : 'Add event'}</button>${id ? '<button class="btn r block" id="eDel" style="margin-top:6px">Delete event</button>' : ''}</div></div>`;
  $('#eGo').onclick = async () => { const v = { title: $('#eT').value.trim(), kind: $('#eK').value, date: $('#eD').value, end: $('#eE').value, time: $('#eTm').value.trim(), venue: $('#eV').value.trim(), desc: $('#eDs').value.trim(), link: /^https?:\/\//.test($('#eL').value.trim()) ? $('#eL').value.trim() : '',
      shifts: $('#eS').value.split('\n').map(l => { const m = l.split(','); return { label: m[0].trim(), need: Math.max(1, parseInt(m[1], 10) || 1) } }).filter(s => s.label), by: H.AUTH.name || H.AUTH.email, at: A.nowIso() };
    if(!v.title || !v.date) return H.toast('Add a title and date', 1);
    try { if(id) await H.S.update('events', id, v); else { v.created = A.nowIso(); id = await H.S.add('events', v) } H.toast('Saved'); location.hash = '#event/' + id } catch(err){ H.toast("Couldn't save: " + (err.code||err.message), 1) } };
  if($('#eDel')) $('#eDel').onclick = async () => { if(!confirm('Delete this event?')) return; await H.S.del('events', id); location.hash = '#club/events' };
}
async function viewEvent(id){
  const { $, esc, setHead } = H;
  setHead('Event', 'Éanna Hub', '#club/events');
  const e = await H.S.get('events', id).catch(() => null);
  if(!e){ $('#view').innerHTML = '<div class="empty"><b>Event not found</b></div>'; return }
  const signed = !!H.AUTH.uid;
  const [rs, su] = signed ? await Promise.all([H.S.list('rsvps', [['event','==',id]]).catch(() => []), H.S.list('signups', [['event','==',id]]).catch(() => [])]) : [[], []];
  const going = rs.some(r => r.uid === H.AUTH.uid);
  const name = () => (A.me && A.me.username) || H.AUTH.name || (H.AUTH.email||'').split('@')[0];
  const ics = `data:text/calendar;charset=utf-8,${encodeURIComponent(['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT',`DTSTART;VALUE=DATE:${e.date.replace(/-/g,'')}`,`SUMMARY:${e.title}`,`LOCATION:${e.venue||''}`,`DESCRIPTION:${(e.desc||'').replace(/\n/g,'\\n')}`,'END:VEVENT','END:VCALENDAR'].join('\r\n'))}`;
  $('#view').innerHTML = `<div class="narrow"><div class="tc"><span class="pill p-or">${esc(e.kind||'Event')}</span><div class="h2" style="color:#fff;margin:6px 0">${esc(e.title)}</div><div style="opacity:.9">${fmtD(e.date)}${e.end && e.end !== e.date ? ' – ' + fmtD(e.end) : ''}${e.time ? ' · ' + esc(e.time) : ''}</div>${e.venue ? `<div style="opacity:.9">📍 ${esc(e.venue)}</div>` : ''}</div>
    ${e.desc ? H.card('Details', `<div style="white-space:pre-wrap;margin-top:6px">${esc(e.desc)}</div>`) : ''}
    <div class="btns">${e.link ? `<a class="btn or" href="${esc(safeHref(e.link))}" target="_blank" rel="noopener">Book / tickets</a>` : ''}<a class="btn g" href="${ics}" download="${esc(e.title)}.ics">Add to calendar</a></div>
    ${signed ? `<button class="btn ${going ? 'g' : ''} block" id="evGo" style="margin-top:8px">${going ? "✓ You're going (tap to undo)" : "I'm going"}</button><div class="sm mut" style="text-align:center;margin-top:4px">${rs.length} going</div>` : '<a class="btn g block" href="#join" style="margin-top:8px">Join the hub to say you\'re going</a>'}
    ${(e.shifts||[]).length ? H.card('Volunteers needed', e.shifts.map((s,i) => { const who = su.filter(x => x.shift === i), me = who.some(x => x.uid === H.AUTH.uid);
      return `<div class="row" style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="f"><b>${esc(s.label)}</b><div class="sm mut">${who.length}/${s.need}${who.length ? ' · ' + who.map(x => esc(x.name)).join(', ') : ''}</div></div>${signed ? `<button class="btn ${me?'g':''} sm" data-sh="${i}" ${!me && who.length >= s.need ? 'disabled' : ''}>${me ? 'Leave' : who.length >= s.need ? 'Full' : 'Sign up'}</button>` : ''}</div>` }).join('')) : ''}
    ${H.can('events') ? `<a class="btn g block" href="#club/events/edit:${encodeURIComponent(id)}" style="margin-top:8px">Edit event</a>` : ''}</div>`;
  if($('#evGo')) $('#evGo').onclick = async () => { const k = `${id}_${H.AUTH.uid}`; try { going ? await H.S.del('rsvps', k) : await H.S.set('rsvps', k, { event: id, uid: H.AUTH.uid, name: name() }); viewEvent(id) } catch(err){ H.toast("Couldn't save: " + (err.code||err.message), 1) } };
  $('#view').querySelectorAll('[data-sh]').forEach(b => b.onclick = async () => { const i = +b.dataset.sh, k = `${id}_${i}_${H.AUTH.uid}`; const me = su.some(x => x.shift === i && x.uid === H.AUTH.uid);
    try { me ? await H.S.del('signups', k) : await H.S.set('signups', k, { event: id, shift: i, uid: H.AUTH.uid, name: name() }); viewEvent(id) } catch(err){ H.toast("Couldn't save: " + (err.code||err.message), 1) } });
}

/* ---------- game days ---------- */
SEC.gameday = async (el) => {
  const { esc } = H;
  const end = addDays(H.TODAY, 7);
  const games = H.G.filter(g => g.d && g.d >= H.TODAY && g.d <= end && !g.status).sort((a,b) => (a.d + (a.tm||'')).localeCompare(b.d + (b.tm||'')));
  const gd = await H.S.list('gameday').catch(() => []);
  const fav = (H.lsGet('eanna-hub-favs', {}) || {}).teams || [];
  games.sort((a,b) => (fav.includes(b.team)?1:0) - (fav.includes(a.team)?1:0));
  el.innerHTML = `<div class="banner b-pu" style="margin-bottom:10px">The next 7 days. Coaches and managers add meet times, kit and ticket links on each game.</div>
    ${games.map(g => { const x = gd.find(d => d.key === H.gameKey(g)); return `<a class="mt" href="#game/${encodeURIComponent(H.gameKey(g))}" style="text-decoration:none;color:inherit"><img class="cr" src="assets/crest.png" alt=""><span class="vs">VS</span>${H.crest(g.o)}<div class="who"><b>${fav.includes(g.team)?'★ ':''}${esc(g.team)}</b><span>${fmtD(g.d)} · ${esc(g.tm||'TBC')} · ${g.h ? 'Home' : 'Away'}${x ? ' · <b style="color:var(--ok)">Game day info ✓</b>' : ''}</span></div>${x && x.tickets ? '<span class="pill p-or">Tickets</span>' : ''}</a>` }).join('') || '<div class="cd empty"><b>No games in the next 7 days</b></div>'}`;
};
async function gameDayCard(key){
  const { esc, $ } = H;
  const g = H.G.find(x => H.gameKey(x) === key); if(!g) return;
  const x = await H.S.get('gameday', safe(key)).catch(() => null);
  const canEdit = H.can('editFixtures', g.team);
  const view = $('#view'); if(!view) return;
  const rows = x ? [['🕒 Meet', x.meet], ['👕 Kit', x.kit], ['🅿️ Parking', x.parking], ['ℹ️ Info', x.info]].filter(r => r[1]) : [];
  if(!x && !canEdit && !g.h) return;
  const html = `<div class="cd" id="gdCard" style="display:grid;gap:6px"><div class="row sp"><div class="lbl">Game day</div>${canEdit ? '<button class="btn g sm" id="gdEdit">' + (x ? 'Edit' : '＋ Add game day info') + '</button>' : ''}</div>
    ${rows.map(r => `<div class="row" style="gap:8px"><span style="width:84px" class="sm mut">${r[0]}</span><b class="f" style="white-space:pre-wrap">${esc(r[1])}</b></div>`).join('')}
    ${x && x.tickets ? `<a class="btn or block" href="${esc(safeHref(x.tickets))}" target="_blank" rel="noopener">🎟 Get tickets (ClubZap)</a>` : g.h && !x ? '<a class="btn g block" href="https://eannabasketball.clubzap.com" target="_blank" rel="noopener">🎟 Tickets on ClubZap</a>' : ''}
    ${!rows.length && !(x && x.tickets) && canEdit ? '<div class="sm mut">Add the meet time, kit, parking and a ClubZap ticket link for players and supporters.</div>' : ''}<div id="gdForm"></div></div>`;
  const anchor = view.querySelector('.tc') || view.firstElementChild;
  anchor ? anchor.insertAdjacentHTML('afterend', html) : view.insertAdjacentHTML('afterbegin', html);
  if($('#gdEdit')) $('#gdEdit').onclick = () => { $('#gdForm').innerHTML = `<div style="display:grid;gap:8px;margin-top:6px">
      <div class="grid2"><label class="fld"><span>Meet time</span><input id="gdM" value="${esc(x&&x.meet||'')}" placeholder="e.g. 6:15pm at the hall"></label><label class="fld"><span>Kit</span><input id="gdK" value="${esc(x&&x.kit||'')}" placeholder="Home black / away white"></label></div>
      <label class="fld"><span>Parking</span><input id="gdP" value="${esc(x&&x.parking||'')}"></label>
      <label class="fld"><span>Info for players and supporters</span><textarea id="gdI" rows="3">${esc(x&&x.info||'')}</textarea></label>
      <label class="fld"><span>ClubZap ticket link (optional)</span><input id="gdT" type="url" value="${esc(x&&x.tickets||'')}" placeholder="https://eannabasketball.clubzap.com/…"></label>
      <button class="btn sm" id="gdSave" style="justify-self:start">Save game day info</button></div>`;
    $('#gdSave').onclick = async () => { const t = $('#gdT').value.trim();
      try { await H.S.set('gameday', safe(key), { key, team: g.team, meet: $('#gdM').value.trim(), kit: $('#gdK').value.trim(), parking: $('#gdP').value.trim(), info: $('#gdI').value.trim(), tickets: /^https?:\/\//.test(t) ? t : '', by: H.AUTH.name || H.AUTH.email, at: A.nowIso() }); H.toast('Saved'); H.route() }
      catch(e){ H.toast("Couldn't save: " + (e.code||e.message), 1) } } };
}

/* ---------- newsletter (public) & content pack (media team) ---------- */
async function weekData(wk){
  const end = addDays(wk, 6);
  const games = H.G.filter(g => g.d >= wk && g.d <= end);
  const played = games.filter(g => typeof g.us === 'number');
  const boxes = Object.values(H.BOXES).filter(b => b.d >= wk && b.d <= end && ['full','first'].includes(b.mode));
  const tops = boxes.map(b => { const l = (b.lines||[]).filter(l => l.pts > 0).sort((a,c) => c.pts - a.pts)[0]; return l ? { ...l, team: b.team, o: b.o, sex: b.sex } : null }).filter(Boolean).sort((a,b) => b.pts - a.pts);
  const potg = boxes.filter(b => b.potg).map(b => ({ ...b.potg, team: b.team, o: b.o }));
  const posts = (await H.S.list('posts', [['status','==','live'], ['membersOnly','==',false]]).catch(() => [])).filter(p => p.created && p.created.slice(0,10) >= wk && p.created.slice(0,10) <= end);
  const next = H.G.filter(g => g.d > end && g.d <= addDays(end, 7) && !g.status).sort((a,b) => (a.d + (a.tm||'')).localeCompare(b.d + (b.tm||'')));
  const evs = (await H.S.list('events').catch(() => [])).filter(e => e.date > end && e.date <= addDays(end, 21));
  return { end, games, played, tops, potg, posts, next, evs, won: played.filter(g => g.us > g.th).length };
}
SEC.newsletter = async (el, arg) => {
  const { esc } = H;
  const last = addDays(monday(H.TODAY), -7);
  const wk = /^\d{4}-\d{2}-\d{2}$/.test(arg || '') ? monday(arg) : last;
  const d = await weekData(wk);
  const link = `${location.origin}${location.pathname}#club/newsletter/${wk}`;
  el.innerHTML = `<div class="narrow"><div class="tc"><div class="lbl">Éanna weekly</div><div class="h2" style="color:#fff;margin:4px 0">${fmtD(wk)} – ${fmtD(d.end)}</div><div style="opacity:.9">${d.played.length} games · ${d.won} won · ${d.played.length - d.won} lost</div>
      <div class="row" style="gap:6px;margin-top:10px"><a class="btn w sm" href="#club/newsletter/${addDays(wk,-7)}">‹ Week before</a>${wk < last ? `<a class="btn w sm" href="#club/newsletter/${addDays(wk,7)}">Next week ›</a>` : ''}<button class="btn or sm" id="nlShare">Share</button></div></div>
    ${d.tops.length ? H.card('Top performers', d.tops.slice(0,6).map(p => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><b class="f">${esc(p.name)}</b><span class="sm mut">${esc(p.team)} v ${esc(H.oname(p.o))}</span><b style="font-family:var(--num);font-size:20px;margin-left:8px">${p.pts}</b></div>`).join('')) : ''}
    ${d.potg.length ? H.card("Players of the game · coaches' picks", d.potg.map(p => `<div style="padding:6px 0;border-bottom:1px solid var(--line)"><b>${esc(p.name)}</b> <span class="sm mut">${esc(p.team)}</span>${p.note ? `<div class="sm">“${esc(p.note)}”</div>` : ''}</div>`).join('')) : ''}
    ${H.card('Results', d.played.map(g => `<a class="row" href="#game/${encodeURIComponent(H.gameKey(g))}" style="padding:6px 0;border-bottom:1px solid var(--line);text-decoration:none;color:inherit"><span class="f">${esc(g.team)} v ${esc(H.oname(g.o))}</span><b class="${g.us>g.th?'w':'l'}">${g.us}–${g.th}</b></a>`).join('') || '<div class="sm mut">No results this week.</div>')}
    ${d.posts.length ? H.card('Club news', d.posts.map(p => `<a href="#post/${encodeURIComponent(p.id)}" style="display:block;padding:6px 0;border-bottom:1px solid var(--line);color:inherit;text-decoration:none"><span class="pill p-pu">${esc(p.tag||'News')}</span> ${esc((p.text||'').slice(0,120))}</a>`).join('')) : ''}
    ${H.card('Coming up next week', d.next.slice(0,14).map(g => `<div class="row" style="padding:5px 0;border-bottom:1px solid var(--line)"><span class="sm mut" style="width:86px">${fmtD(g.d)}</span><span class="f sm">${esc(g.team)} v ${esc(H.oname(g.o))}</span><span class="sm">${esc(g.tm||'')}</span></div>`).join('') || '<div class="sm mut">No games next week.</div>')}
    ${d.evs.length ? H.card('Events', d.evs.map(e => `<a class="row" href="#event/${encodeURIComponent(e.id)}" style="padding:5px 0;color:inherit;text-decoration:none"><b class="f">${esc(e.title)}</b><span class="sm mut">${fmtD(e.date)}</span></a>`).join('')) : ''}</div>`;
  el.querySelector('#nlShare').onclick = async () => { try { if(navigator.share) await navigator.share({ title: 'Éanna weekly', url: link }); else { await navigator.clipboard.writeText(link); H.toast('Link copied') } } catch(e){} };
};
async function viewPack(arg){
  const { $, esc, setHead } = H;
  setHead('Weekly content pack', 'For the media team', '#club');
  if(!H.can('carousel')){ $('#view').innerHTML = '<div class="empty"><b>Media team only</b></div>'; return }
  const wk = /^\d{4}-\d{2}-\d{2}$/.test(arg || '') ? monday(arg) : addDays(monday(H.TODAY), -7);
  const d = await weekData(wk);
  const ms = [];
  Object.values(H.BOXES).forEach(b => (b.lines||[]).forEach(l => { if(l.pts >= 30 && b.d >= wk && b.d <= d.end) ms.push(`${l.name} scored ${l.pts} for ${b.team} v ${H.oname(b.o)}`) }));
  const items = [
    ['Carousel', `Top performers · ${fmtD(wk)}–${fmtD(d.end)}`, `${d.tops.length} performers · build it in Admin › Carousel`, '#admin/carousel'],
    ...d.played.filter(g => g.team.startsWith("Men's Super") || g.team.startsWith("Women's") ).map(g => ['Result graphic', `${g.team} ${g.us}–${g.th} ${H.oname(g.o)}`, g.us > g.th ? 'Win' : 'Loss', '#game/' + encodeURIComponent(H.gameKey(g))]),
    ...d.potg.map(p => ['Player of the game', `${p.name} · ${p.team}`, p.note || '', '']),
    ...ms.map(m => ['Milestone', m, 'Post idea', '']),
    ...d.posts.filter(p => p.photos).map(p => ['Photos', (p.text||'').slice(0,60), `${p.photos} photos (no under-18s)`, '#post/' + encodeURIComponent(p.id)])
  ];
  const text = `Éanna weekly content pack · ${fmtD(wk)}–${fmtD(d.end)}\n\n` + items.map(i => `• ${i[0]}: ${i[1]}${i[2] ? ' (' + i[2] + ')' : ''}`).join('\n') + `\n\nNewsletter: ${location.origin}${location.pathname}#club/newsletter/${wk}`;
  $('#view').innerHTML = `<div class="narrow"><div class="cd row sp"><a class="btn g sm" href="#pack/${addDays(wk,-7)}">‹</a><b>${fmtD(wk)} – ${fmtD(d.end)}</b><a class="btn g sm" href="#pack/${addDays(wk,7)}">›</a></div>
    ${items.map(i => `<${i[3] ? `a href="${esc(safeHref(i[3]))}"` : 'div'} class="cd row" style="text-decoration:none;color:inherit"><span class="pill p-pu">${esc(i[0])}</span><div class="f"><b>${esc(i[1])}</b><div class="sm mut">${esc(i[2])}</div></div></${i[3] ? 'a' : 'div'}>`).join('') || '<div class="cd empty"><b>Nothing for this week yet</b>Approved score-sheets, news photos and milestones show here.</div>'}
    <button class="btn or block" id="pkCopy">Copy the pack for the Media Calendar</button>
    <a class="btn g block" href="https://miloherbst07.github.io/Eanna-Social-Media-Calendar/" target="_blank" rel="noopener" style="margin-top:8px">Open the Media Calendar</a>
    <div class="sm mut" style="margin-top:8px">The Media Calendar is a separate site, so paste the pack there as ideas.</div></div>`;
  $('#pkCopy').onclick = async () => { try { await navigator.clipboard.writeText(text); H.toast('Copied') } catch(e){ prompt('Copy this:', text) } };
}

/* ---------- committee dashboard ---------- */
async function viewDash(){
  const { $, esc, setHead } = H, S = H.S;
  setHead('Club dashboard', 'Committee & moderators', '#club');
  if(!H.can('dashboard')){ $('#view').innerHTML = '<div class="empty"><b>Committee only</b></div>'; return }
  $('#view').innerHTML = '<div class="empty"><b>Counting…</b></div>';
  const [users, posts, ans, evs, subs, inbox] = await Promise.all([S.list('users'), S.list('posts', [['status','==','live']]), S.list('answers', [['status','==','live']]), S.list('events')].map(p => p.catch(() => [])).concat([H.can('approveSheets') ? S.listSubmissions().catch(() => []) : Promise.resolve([]), S.list('inbox').catch(() => [])]));
  const month = H.TODAY.slice(0, 7), wkAgo = addDays(H.TODAY, -7);
  const played = H.G.filter(g => typeof g.us === 'number'), won = played.filter(g => g.us > g.th).length;
  const teams = [...new Set(H.G.map(g => g.team))];
  const best = teams.map(t => { const p = played.filter(g => g.team === t); return { t, n: p.length, w: p.filter(g => g.us > g.th).length } }).filter(x => x.n >= 3).sort((a,b) => b.w/b.n - a.w/a.n).slice(0, 5);
  const tile = (n, l) => `<div class="cd" style="text-align:center"><div style="font-family:var(--num);font-size:34px;line-height:1">${n}</div><div class="sm mut">${l}</div></div>`;
  const summary = `Éanna Basketball Club, Rathfarnham · ${H.TODAY}\n${teams.length} teams this season across DMBB, DLBB and Basketball Ireland competitions. ${played.length} games played so far, ${won} won.\nThe Éanna Hub has ${users.length} member accounts (${users.filter(u => u.kind === 'supporter').length} supporters, ${users.filter(u => u.age !== '18+').length} under 18), ${users.filter(u => (u.lastSeen||'') >= wkAgo).length} active in the last week.\nSponsors Griffith College and UPMC Sports Surgery Clinic appear on every hub page and every weekly top-performers carousel.`;
  $('#view').innerHTML = `<div class="dashg">${tile(users.length, 'Accounts')}${tile(users.filter(u => (u.created||'').startsWith(month)).length, 'Joined this month')}${tile(users.filter(u => (u.lastSeen||'') >= wkAgo).length, 'Active this week')}${tile(`${won}–${played.length - won}`, 'Season W–L')}${tile(posts.filter(p => p.status === 'live').length, 'News posts')}${tile(ans.filter(a => a.status === 'live').length, 'Community answers')}${tile(subs.filter(s => s.status === 'approved').length, 'Score-sheets in')}${tile(evs.filter(e => e.date >= H.TODAY).length, 'Events coming up')}</div>
    <div class="cards"><div>${H.card('Accounts by type', [['Members', users.filter(u => u.kind === 'member').length], ['Supporters', users.filter(u => u.kind === 'supporter').length], ['Under 18', users.filter(u => u.age !== '18+').length], ['Waiting for a parent', users.filter(u => u.status === 'pending-parent').length], ['Questions for moderators (open)', inbox.filter(i => i.status === 'sent').length]].map(r => `<div class="row sp" style="padding:6px 0;border-bottom:1px solid var(--line)"><span>${r[0]}</span><b>${r[1]}</b></div>`).join(''))}
      ${H.card('Best records (3+ games)', best.map(b => `<a class="row sp" href="#team/${encodeURIComponent(b.t)}" style="padding:6px 0;border-bottom:1px solid var(--line);color:inherit;text-decoration:none"><span>${esc(b.t)}</span><b>${b.w}–${b.n - b.w}</b></a>`).join('') || '<div class="sm mut">Not enough games yet.</div>')}</div>
      <div>${H.card('Sponsor & grant summary', `<textarea id="dSum" rows="8" style="width:100%;border:1px solid var(--line);border-radius:10px;padding:8px;font:inherit;margin-top:6px">${esc(summary)}</textarea><button class="btn sm" id="dCopy" style="margin-top:6px">Copy</button>`)}</div></div>`;
  $('#dCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#dSum').value); H.toast('Copied') } catch(e){ $('#dSum').select() } };
}

/* ---------- plug in ---------- */
PLUG.push({
  routes: ['club', 'notes', 'rooms', 'room', 'event', 'pack', 'dash'], tab: 'club',
  async start(){
    H = window.Hub; A = window.HubAccounts;
    Object.assign(H.V, { club: viewClub, notes: viewNotes, rooms: viewRooms, room: id => viewRoom(id), event: id => viewEvent(id), pack: viewPack, dash: viewDash });
    const game = H.V.game; H.V.game = key => { game(key); gameDayCard(key).catch(e => console.warn('game day', e)) };
    // installable app + offline copy of the pages
    if('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(e => console.warn('sw', e));
    setInterval(pollNew, 60000); setTimeout(pollNew, 4000);
  },
  head(el){ head(el) },
  async onAuth(){ bellAt = 0 }
});
})();
