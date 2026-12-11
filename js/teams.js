// Éanna Hub: team areas (Stage 3b) — training schedule, who's going, team chat.
//  training/{id}        { team, date, time, end, venue, note, cancelled, by, created }   coaches/managers of the team
//  avail/{item_uid}     { item, team, uid, name, for, ans:'yes'|'no'|'maybe', at }       item = t_<trainingId> | g_<gameKey>
//  tchat/{id}           { team, uid, name, badge, text, at, hidden }                     the team's players, parents and coaches
// A team area is for people whose profile has that team confirmed, plus its coaches/managers and moderators.
// No private messages anywhere: team chat is open to the whole team and moderators. Under-18s can post 08:00–22:00.
(function(){
'use strict';
const PLUG = window.HubPlugins = window.HubPlugins || [];
const MODQ = window.HubModQueue = window.HubModQueue || [];
let H, A, chatTimer = null;
const safe = k => encodeURIComponent(k).replace(/\./g, '%2E');
const ANS = [['yes', 'Going', '✓'], ['maybe', 'Maybe', '?'], ['no', "Can't", '✕']];
const dub = () => +new Intl.DateTimeFormat('en-IE', { hour: 'numeric', hour12: false, timeZone: 'Europe/Dublin' }).format(new Date());
const fmtD = d => H.fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' });
const addDays = (d, n) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10) };
const myName = () => (A.me && A.me.username) || H.AUTH.name || (H.AUTH.email || '').split('@')[0];
const forKey = 'eanna-hub-answer-for';
window.addEventListener('hashchange', () => { if(chatTimer && !location.hash.startsWith('#squad/')){ chatTimer(); chatTimer = null } });

function myTeams(){ return (A && A.me && A.me.teams) || [] }
function onTeam(team){ return myTeams().includes(team) }
function isStaff(team){ return H.can('editFixtures', team) || H.can('moderate') }
function access(team){ return !!H.AUTH.uid && (onTeam(team) || isStaff(team)) }

async function items(team, days = 21){
  const end = addDays(H.TODAY, days);
  const tr = (await H.S.list('training', [['team', '==', team]]).catch(() => [])).filter(t => t.date >= H.TODAY && t.date <= end)
    .map(t => ({ item: 't_' + t.id, kind: 'training', id: t.id, date: t.date, time: t.time || '', title: 'Training', sub: [t.time + (t.end ? '–' + t.end : ''), t.venue].filter(Boolean).join(' · '), note: t.note, cancelled: t.cancelled, raw: t }));
  const gs = H.G.filter(g => g.team === team && g.d && g.d >= H.TODAY && g.d <= end && typeof g.us !== 'number')
    .map(g => ({ item: 'g_' + safe(H.gameKey(g)), kind: 'game', date: g.d, time: g.tm || '', title: `${g.h ? 'vs' : '@'} ${H.oname(g.o)}`, sub: [g.tm || 'Time TBC', g.h ? 'Home' : 'Away', g.v].filter(Boolean).join(' · '), game: g }));
  return [...tr, ...gs].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

/* ---------- the team area ---------- */
async function viewSquad(team, tab){
  const { $, esc, setHead } = H;
  team = team || myTeams()[0] || '';
  tab = tab === 'chat' ? 'chat' : 'schedule';
  setHead(team || 'My team', 'Team area · training, who\'s going, chat', team ? '#team/' + encodeURIComponent(team) : '#club');
  if(!H.AUTH.uid){ $('#view').innerHTML = `<div class="narrow"><div class="cd empty"><b>Sign in to see your team</b>Training times, who's going and the team chat are for the team's players, parents and coaches.<a class="btn" href="#join" style="margin-top:10px">Join or sign in</a></div></div>`; return }
  if(!team || !access(team)){ $('#view').innerHTML = `<div class="narrow"><div class="cd empty"><b>${team ? 'This team area is for the team' : 'No team yet'}</b>${team ? 'Players, parents and coaches of ' + esc(team) + ' can see it.' : ''} Add your team in your profile. A moderator confirms it, then the team area opens.<a class="btn g" href="#me" style="margin-top:10px">My profile</a></div></div>`; return }
  const teams = [...new Set([...myTeams(), ...(isStaff(team) && !onTeam(team) ? [team] : [])])];
  $('#view').innerHTML = `<div class="narrow">
    ${teams.length > 1 ? `<div class="row wrap" style="gap:6px;margin-bottom:8px">${teams.map(t => `<a class="chipl" href="#squad/${encodeURIComponent(t)}/${tab}" style="${t === team ? 'background:var(--grad);color:#fff;border:0' : ''}">${esc(t)}</a>`).join('')}</div>` : ''}
    <nav class="atabs"><a href="#squad/${encodeURIComponent(team)}/schedule" class="${tab === 'schedule' ? 'on' : ''}">Schedule & who's going</a><a href="#squad/${encodeURIComponent(team)}/chat" class="${tab === 'chat' ? 'on' : ''}">Team chat</a></nav>
    <div id="sqBody"></div></div>`;
  if(tab === 'chat') return chat(team, $('#sqBody'));
  return schedule(team, $('#sqBody'));
}

async function schedule(team, el){
  const { esc } = H;
  const list = await items(team);
  const av = await H.S.list('avail', [['team', '==', team]]).catch(() => []);
  const staff = isStaff(team);
  const roster = staff ? (await H.S.list('users', [['teams', 'array-contains', team]]).catch(() => [])).filter(u => u.status === 'active' && !/coach|manager/i.test(u.role || '')) : [];
  const parent = A.me && /parent/i.test(A.me.role || '');
  const answerFor = H.lsGet(forKey, '');
  el.innerHTML = `${staff ? `<div class="row" style="gap:6px;margin:4px 0 10px"><button class="btn sm" id="trAdd">＋ Add training</button><span class="sm mut">Players and parents get a reminder the day before if they haven't answered.</span></div><div id="trForm"></div>` : ''}
    ${parent ? `<label class="fld" style="margin-bottom:10px"><span>Answering for (your child's first name)</span><input id="sqFor" value="${esc(answerFor)}" maxlength="20" placeholder="e.g. Aoife"></label>` : ''}
    ${list.map(it => {
      const mine = av.find(a => a.item === it.item && a.uid === H.AUTH.uid);
      const of = k => av.filter(a => a.item === it.item && a.ans === k);
      const names = k => of(k).map(a => esc(a.for || a.name)).join(', ');
      const answered = new Set(av.filter(a => a.item === it.item).map(a => a.uid));
      const none = roster.filter(u => !answered.has(u.id)).map(u => esc(u.username));
      return `<div class="cd sqi ${it.cancelled ? 'cx' : ''}" data-item="${esc(it.item)}">
        <div class="row sp" style="align-items:flex-start"><div><div class="lbl">${it.kind === 'game' ? '🏀 Game' : '🏃 Training'} · ${fmtD(it.date)}</div><b style="font-size:17px">${esc(it.title)}</b><div class="sm mut">${esc(it.sub)}</div>${it.note ? `<div class="sm" style="margin-top:4px">${esc(it.note)}</div>` : ''}${it.cancelled ? '<div class="pill p-or" style="margin-top:6px">Cancelled</div>' : ''}</div>
        ${it.kind === 'game' ? `<a class="sm" href="#game/${encodeURIComponent(H.gameKey(it.game))}">Game day ›</a>` : staff ? `<button class="btn g sm" data-cx="${esc(it.id)}">${it.cancelled ? 'Restore' : 'Cancel'}</button>` : ''}</div>
        ${it.cancelled ? '' : `<div class="ansrow">${ANS.map(([k, l, i]) => `<button class="ansb ${k} ${mine && mine.ans === k ? 'on' : ''}" data-a="${k}">${i} ${l}</button>`).join('')}</div>
        <details class="who"><summary><b>${of('yes').length}</b> going · <b>${of('maybe').length}</b> maybe · <b>${of('no').length}</b> can't${staff ? ` · <b>${none.length}</b> no answer` : ''}</summary>
          ${ANS.map(([k, l]) => of(k).length ? `<div class="sm"><b>${l}:</b> ${names(k)}</div>` : '').join('')}${staff && none.length ? `<div class="sm mut"><b>No answer yet:</b> ${none.join(', ')}</div>` : ''}</details>`}
      </div>`;
    }).join('') || `<div class="cd empty"><b>Nothing in the next 3 weeks</b>${staff ? 'Add the team\'s training times above.' : 'Your coach adds training here, and games appear by themselves.'}</div>`}`;
  if(el.querySelector('#sqFor')) el.querySelector('#sqFor').oninput = e => H.lsSet(forKey, e.target.value.trim());
  el.querySelectorAll('.sqi .ansb').forEach(b => b.onclick = async () => {
    const item = b.closest('.sqi').dataset.item;
    if(!onTeam(team)) return H.toast('Only the team\'s players and parents answer here', 1);
    try { await H.S.set('avail', item + '_' + H.AUTH.uid, { item, team, uid: H.AUTH.uid, name: myName(), for: parent ? H.lsGet(forKey, '') : '', ans: b.dataset.a, at: A.nowIso() }); schedule(team, el) }
    catch(e){ H.toast("Couldn't save: " + (e.code || e.message), 1) } });
  el.querySelectorAll('[data-cx]').forEach(b => b.onclick = async () => { const t = list.find(x => x.id === b.dataset.cx); await H.S.update('training', t.id, { cancelled: !t.cancelled }).catch(e => H.toast(e.message, 1)); schedule(team, el) });
  if(el.querySelector('#trAdd')) el.querySelector('#trAdd').onclick = () => trainingForm(team, el);
}

function trainingForm(team, el){
  const f = el.querySelector('#trForm');
  f.innerHTML = `<div class="cd" style="display:grid;gap:8px">
    <div class="grid2"><label class="fld"><span>First date</span><input id="trD" type="date" value="${H.TODAY}"></label><label class="fld"><span>Repeat weekly for</span><select id="trN">${[1,2,4,6,8,10,12].map(n => `<option value="${n}">${n === 1 ? 'Just this once' : n + ' weeks'}</option>`).join('')}</select></label></div>
    <div class="grid2"><label class="fld"><span>Start</span><input id="trT" type="time" value="19:00"></label><label class="fld"><span>End</span><input id="trE" type="time" value="20:30"></label></div>
    <label class="fld"><span>Where</span><input id="trV" placeholder="e.g. Firhouse Community Centre"></label>
    <label class="fld"><span>Note (optional)</span><input id="trNo" maxlength="140" placeholder="e.g. Bring both kits"></label>
    <button class="btn sm" id="trGo" style="justify-self:start">Save training</button></div>`;
  f.querySelector('#trGo').onclick = async () => {
    const d = f.querySelector('#trD').value; if(!d) return H.toast('Pick a date', 1);
    const n = +f.querySelector('#trN').value;
    try {
      for(let i = 0; i < n; i++) await H.S.add('training', { team, date: addDays(d, 7 * i), time: f.querySelector('#trT').value, end: f.querySelector('#trE').value, venue: f.querySelector('#trV').value.trim(), note: f.querySelector('#trNo').value.trim(), cancelled: false, by: myName(), created: A.nowIso() });
      H.toast(n > 1 ? `${n} sessions added` : 'Training added'); schedule(team, el);
    } catch(e){ H.toast("Couldn't save: " + (e.code || e.message), 1) } };
}

async function chat(team, el){
  const { esc } = H;
  const u18 = A.isU18 && A.isU18();
  const staff = isStaff(team);
  el.innerHTML = `<div class="banner b-pu" style="margin:6px 0 8px">Everyone on ${esc(team)} sees this chat: players, parents and coaches. Moderators can see it too. No private messages in the hub.</div>
    <div class="cd chat" id="tcBox"></div>
    <div class="row" style="gap:6px;position:sticky;bottom:calc(70px + env(safe-area-inset-bottom,0px));background:var(--bg);padding:6px 0" id="tcBar"></div>`;
  const bar = el.querySelector('#tcBar');
  const open = !u18 || (dub() >= 8 && dub() < 22);
  if(!A.canTalk || !A.canTalk()) bar.innerHTML = '<div class="sm mut">You can read the chat. Posting is switched off for your account right now.</div>';
  else if(!open) bar.innerHTML = '<div class="sm mut">The chat is open for under-18s from 8am to 10pm.</div>';
  else bar.innerHTML = `<label class="fld f"><span>Message the team</span><input id="tcIn" maxlength="500" autocomplete="off"></label><button class="btn" id="tcGo" aria-label="Send">↑</button>`;
  const draw = async (got) => {
    const ms = (got || await H.S.list('tchat', [['team', '==', team]]).catch(() => [])).sort((a, b) => (a.at || '').localeCompare(b.at || '')).slice(-150);
    const box = el.querySelector('#tcBox'); if(!box) return;
    const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
    box.innerHTML = ms.map(m => m.hidden ? (staff ? `<div class="bub" style="opacity:.5"><b>${esc(m.name)}</b><span><i>Hidden by a coach or moderator</i></span></div>` : '') :
      `<div class="bub ${m.uid === H.AUTH.uid ? 'me' : ''}" data-id="${esc(m.id)}"><b>${esc(m.name)}${m.badge ? ' · ' + esc(m.badge) : ''}</b><span>${esc(m.text)}</span><small>${new Date(m.at).toLocaleString('en-IE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}${m.uid !== H.AUTH.uid ? ` · <a href="#" data-rep="${esc(m.id)}">${staff ? 'Hide' : 'Report'}</a>` : ''}</small></div>`).join('') || '<div class="sm mut" style="text-align:center;padding:20px">No messages yet. Say hello to the team.</div>';
    box.querySelectorAll('[data-rep]').forEach(a => a.onclick = async e => { e.preventDefault(); const id = a.dataset.rep, m = ms.find(x => x.id === id);
      if(staff){ await H.S.update('tchat', id, { hidden: true }).catch(() => {}); await Promise.resolve(A.logMod('Chat message hidden', m.name, team + ': ' + m.text.slice(0, 60))).catch(() => {}); return draw() }
      const why = prompt('What\'s wrong with this message?'); if(!why) return;
      await H.S.add('reports', { kind: 'chat', target: id, post: team, uid: H.AUTH.uid, username: myName(), reason: why.slice(0, 300), status: 'open', created: A.nowIso() }).catch(() => {}); H.toast('Thanks. A moderator will look at it.') });
    if(atEnd) box.scrollTop = box.scrollHeight;
  };
  await draw(); el.querySelector('#tcBox').scrollTop = 1e6;
  H.lsSet('eanna-hub-chat-seen-' + H.AUTH.uid + '-' + team, A.nowIso());
  if(chatTimer) chatTimer(); chatTimer = H.S.live('tchat', [['team', '==', team]], ms => draw(ms));
  const send = async () => { const i = el.querySelector('#tcIn'); const t = i.value.trim(); if(!t) return;
    if(window.rude(t)) return H.toast("Let's keep it friendly. That message wasn't sent.", 1);
    i.value = '';
    const badge = (A.me && (A.me.kind === 'supporter' ? 'Supporter' : A.me.role)) || (staff ? 'Coach' : '');
    try { await H.S.add('tchat', { team, uid: H.AUTH.uid, name: myName(), badge, text: t, at: A.nowIso(), hidden: false }); el.querySelector('#tcBox').scrollTop = 1e6 } catch(e){ H.toast("Couldn't send: " + (e.code || e.message), 1) } };
  if(el.querySelector('#tcGo')){ el.querySelector('#tcGo').onclick = send; el.querySelector('#tcIn').onkeydown = e => { if(e.key === 'Enter') send() } }
}

/* ---------- on the team page: the next session and quick answers ---------- */
async function teamCard(team){
  if(!access(team)) return;
  const view = H.$('#view'); if(!view) return;
  const list = (await items(team, 14)).filter(x => !x.cancelled);
  const next = list[0];
  const av = next ? await H.S.list('avail', [['team', '==', team]]).catch(() => []) : [];
  const going = next ? av.filter(a => a.item === next.item && a.ans === 'yes').length : 0;
  const mine = next && av.find(a => a.item === next.item && a.uid === H.AUTH.uid);
  const msgs = await H.S.list('tchat', [['team', '==', team]]).catch(() => []);
  const seen = H.lsGet('eanna-hub-chat-seen-' + H.AUTH.uid + '-' + team, '');
  const unread = msgs.filter(m => !m.hidden && m.uid !== H.AUTH.uid && (m.at || '') > seen).length;
  const html = `<div class="cd sqcard" id="sqCard"><div class="row sp"><div class="lbl">Team area</div><span class="pill p-pu">Team only</span></div>
    ${next ? `<a class="row" href="#squad/${encodeURIComponent(team)}" style="gap:10px;color:inherit;text-decoration:none;margin-top:6px"><span class="ball">${next.kind === 'game' ? '🏀' : '🏃'}</span><div class="f"><b>${H.esc(next.title)} · ${fmtD(next.date)}</b><div class="sm mut">${H.esc(next.sub)} · ${going} going</div></div><span class="pill ${mine ? 'p-pu' : 'p-or'}">${mine ? (ANS.find(a => a[0] === mine.ans) || [])[1] : 'Answer'}</span></a>` : '<div class="sm mut" style="margin-top:6px">No training or games in the next two weeks.</div>'}
    <div class="row" style="gap:6px;margin-top:10px"><a class="btn sm" href="#squad/${encodeURIComponent(team)}/schedule">Schedule & who's going</a><a class="btn g sm" href="#squad/${encodeURIComponent(team)}/chat">Team chat${unread ? ` · ${unread} new` : ''}</a></div></div>`;
  const anchor = view.querySelector('.wood');
  if(anchor) anchor.insertAdjacentHTML('afterend', html);
  else { view.innerHTML = ''; view.insertAdjacentHTML('afterbegin', html) }
}

/* ---------- moderation: reported chat messages ---------- */
MODQ.push({
  task: 'moderate', label: 'Team chat',
  async load(){
    const S = H.S;
    const reps = (await S.list('reports', [['status', '==', 'open']]).catch(() => [])).filter(r => r.kind === 'chat');
    const out = [];
    for(const r of reps){
      const m = await S.get('tchat', r.target).catch(() => null);
      out.push({ id: 'c' + r.id, kind: 'Reported', cls: 'report', title: m ? m.text.slice(0, 70) : '(message already removed)', who: `${r.post} chat · ${m ? m.name : ''} · reported by ${r.username}: "${r.reason}"`, body: m ? m.text : '', created: r.created,
        actions: [['Keep it', async () => { await S.update('reports', r.id, { status: 'closed' }); await A.logMod('Report closed', r.username, 'chat message kept') }],
                  ['Hide message', async () => { if(m) await S.update('tchat', m.id, { hidden: true }); await S.update('reports', r.id, { status: 'closed' }); await A.logMod('Chat message hidden after report', m ? m.name : '', r.reason) }, 'r']] });
    }
    return out;
  }
});

PLUG.push({
  routes: ['squad'], tab: 'club',
  async start(){
    H = window.Hub; A = window.HubAccounts;
    H.V.squad = (a, b) => viewSquad(a, b);
    const team = H.V.team; H.V.team = name => { team(name); teamCard(name).catch(e => console.warn('team area', e)) };
  }
});
window.HubTeams = { myTeams, access };
})();
