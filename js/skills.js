// Éanna Hub: Skills — short drill videos (ball handling, shooting...) sorted into sections, played inside the app,
// downloadable, and sent to the teams the coach picks (all underage teams, the whole club, or chosen teams).
//  skills/{id}      { title, note, section, url, file:{url,key,thumb,name,size,dur,type}|null, aud:'u'|'all'|'teams', teams:[],
//                     by, byUid, created, hidden }                       coaches, media team, moderators
//  skillsecs/{id}   { name, emoji, order }                               sections, same people can edit
//  skilldone/{skill_uid} { item, uid, name, teams, at }                  "I did it" ticks
// Uploaded videos go to the club's R2 storage through the upload worker (it checks the person is staff).
// Also gives Watch an in-app player (window.HubPlayer).
(function(){
'use strict';
const PLUG = window.HubPlugins = window.HubPlugins || [];
let H, A;
const UPLOADER = 'https://eanna-library-upload.miloherbst7.workers.dev';
const MAX_MB = 400;
const DEFAULT_SECS = [['ball', 'Ball handling', '🏀'], ['shoot', 'Shooting', '🎯'], ['finish', 'Finishing', '🔥'], ['pass', 'Passing', '🤝'],
  ['def', 'Defence', '🛡'], ['foot', 'Footwork', '👟'], ['fit', 'Fitness', '💪']].map(([id, name, emoji], i) => ({ id, name, emoji, order: i }));
const UNDER = t => /^U\d{1,2}\b/i.test(t || '');
const okUrl = u => /^https:\/\/[^\s"'<>]+$/i.test(u || '');
const rid = () => Math.random().toString(36).slice(2, 10);
const ago = iso => { const m = (Date.now() - new Date(iso)) / 6e4; return m < 60 ? Math.max(1, Math.round(m)) + 'm' : m < 1440 ? Math.round(m / 60) + 'h' : Math.round(m / 1440) + 'd' };
const mmss = s => s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '';

/* ---------- player: plays any video inside the app ---------- */
const ytId = u => { const m = String(u).match(/(?:youtu\.be\/|v=|shorts\/|embed\/|live\/)([\w-]{11})/); return m ? m[1] : '' };
function embedSrc(u){
  u = String(u || ''); let m;
  if((m = ytId(u))) return `https://www.youtube-nocookie.com/embed/${m}?playsinline=1&rel=0&modestbranding=1`;
  if((m = u.match(/instagram\.com\/(?:[\w.]+\/)?(?:reel|reels|p|tv)\/([\w-]+)/i))) return `https://www.instagram.com/reel/${m[1]}/embed/`;
  if((m = u.match(/tiktok\.com\/.*\/video\/(\d+)/i))) return `https://www.tiktok.com/embed/v2/${m[1]}`;
  if((m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/i))) return `https://player.vimeo.com/video/${m[1]}`;
  if((m = u.match(/drive\.google\.com\/file\/d\/([\w-]+)/i))) return `https://drive.google.com/file/d/${m[1]}/preview`;
  if(/facebook\.com|fb\.watch/i.test(u)) return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(u)}&show_text=false`;
  return '';
}
const isFileUrl = u => /\.(mp4|mov|m4v|webm)(\?|$)/i.test(u || '');
const tall = u => /shorts\/|instagram|tiktok/i.test(u || '');
function player(v){
  const { esc } = H;
  const f = v.file && v.file.url ? v.file : (isFileUrl(v.url) ? { url: v.url } : null);
  if(f) return `<div class="plr vid"><video controls playsinline preload="metadata" ${f.thumb ? `poster="${esc(safeSrc(f.thumb))}"` : ''} src="${esc(safeSrc(f.url))}"></video></div>`;
  const src = embedSrc(v.url);
  if(src) return `<div class="plr ${tall(v.url) ? 'tall' : ''}"><iframe src="${esc(src)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin" title="${esc(v.title || 'Video')}"></iframe></div>`;
  return `<a class="cd row" href="${esc(safeHref(v.url))}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit"><span class="ball">▶</span><div class="f"><b>Open the video</b><div class="sm mut">This link can't play inside the app</div></div><span>↗</span></a>`;
}

/* ---------- download (uploaded files only) ---------- */
function dlHref(f, title){
  if(!f || !f.key) return f && f.url ? safeHref(f.url) : '';
  const ext = (f.name || f.key).match(/\.\w+$/); const name = (title || 'Eanna drill').replace(/[^\w\- ]+/g, '').trim().slice(0, 60) + (ext ? ext[0] : '.mp4');
  return `${UPLOADER}/dl?key=${encodeURIComponent(f.key)}&name=${encodeURIComponent(name)}`;
}

/* ---------- upload through the worker ---------- */
async function putFile(blob, name, onp){
  const S = H.S; const tk = S.token ? await S.token() : '';
  if(!tk) throw new Error('Uploads work on the live hub when you are signed in');
  const pre = S.project === 'eanna-hub-test' ? 'hubt' : 'hub';
  const safe = (name || 'video').normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').slice(-80);
  const key = `${pre}/s/${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${rid()}/${safe}`;
  const Hd = { Authorization: 'Bearer ' + tk }, ct = blob.type || 'application/octet-stream', q = 'key=' + encodeURIComponent(key);
  const bad = async r => { let m = ''; try { m = (await r.json()).error } catch(e){} return new Error(m || 'Upload failed (' + r.status + ')') };
  if(blob.size <= 90e6){
    const r = await fetch(`${UPLOADER}/put?${q}`, { method: 'PUT', headers: { ...Hd, 'Content-Type': ct }, body: blob });
    if(!r.ok) throw await bad(r); onp && onp(1); return { url: (await r.json()).url, key };
  }
  const c = await fetch(`${UPLOADER}/mpu/create?${q}`, { method: 'POST', headers: { ...Hd, 'Content-Type': ct } }); if(!c.ok) throw await bad(c);
  const { uploadId } = await c.json(), PART = 50e6, parts = [];
  for(let i = 0, n = 1; i < blob.size; i += PART, n++){
    const r = await fetch(`${UPLOADER}/mpu/part?${q}&uploadId=${encodeURIComponent(uploadId)}&part=${n}`, { method: 'PUT', headers: Hd, body: blob.slice(i, i + PART) });
    if(!r.ok) throw await bad(r); parts.push(await r.json()); onp && onp(Math.min(1, (i + PART) / blob.size));
  }
  const d = await fetch(`${UPLOADER}/mpu/complete?${q}&uploadId=${encodeURIComponent(uploadId)}`, { method: 'POST', headers: { ...Hd, 'Content-Type': 'application/json' }, body: JSON.stringify({ parts }) });
  if(!d.ok) throw await bad(d); return { url: (await d.json()).url, key };
}
function videoThumb(file){
  return new Promise(res => { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(file);
    const done = x => { URL.revokeObjectURL(v.src); res(x) };
    v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 3) };
    v.onseeked = () => { const s = 540 / Math.max(v.videoWidth, v.videoHeight) || 1; const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * s); c.height = Math.round(v.videoHeight * s);
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); c.toBlob(b => done({ blob: b, dur: v.duration || 0, w: v.videoWidth, h: v.videoHeight }), 'image/jpeg', .8) };
    v.onerror = () => done(null); setTimeout(() => done(null), 15000) });
}

/* ---------- data ---------- */
const staff = () => H.can('postArticles') || H.can('moderate') || H.can('editFixtures');
const myTeams = () => (A && A.me && A.me.teams) || [];
const myName = () => (A.me && A.me.username) || H.AUTH.name || (H.AUTH.email || '').split('@')[0];
function forMe(s){
  if(staff()) return true;
  const t = myTeams();
  if(s.aud === 'all') return true;
  if(s.aud === 'u') return t.some(UNDER);
  return (s.teams || []).some(x => t.includes(x));
}
async function sections(){
  const saved = await H.S.list('skillsecs').catch(() => []);
  return (saved.length ? saved : DEFAULT_SECS).sort((a, b) => (a.order || 0) - (b.order || 0));
}
async function skills(){ return (await H.S.list('skills').catch(() => [])).filter(s => !s.hidden).sort((a, b) => (b.created || '').localeCompare(a.created || '')) }
async function myDone(){
  if(!H.AUTH.uid) return new Set();
  const d = await H.S.list('skilldone', [['uid', '==', H.AUTH.uid]]).catch(() => []);
  return new Set(d.map(x => x.item));
}
const allTeams = () => [...new Set([...(H.G || []).map(g => g.team), ...myTeams()].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const audText = s => s.aud === 'all' ? 'Whole club' : s.aud === 'u' ? 'All underage teams' : (s.teams || []).join(', ');

function thumbOf(s){
  if(s.file && s.file.thumb) return `<img src="${H.esc(safeSrc(s.file.thumb))}" alt="" loading="lazy">`;
  const y = ytId(s.url); if(y) return `<img src="https://i.ytimg.com/vi/${y}/hqdefault.jpg" alt="" loading="lazy">`;
  return `<div class="vph" style="background:var(--grad)"><span>🏀</span></div>`;
}
function card(s, secs, done, big){
  const { esc } = H; const sec = secs.find(x => x.id === s.section);
  return `<a class="skc ${big ? 'big' : ''}" href="#skill/${encodeURIComponent(s.id)}">
    <div class="skth">${thumbOf(s)}<span class="vplay">▶</span>${s.file && s.file.dur ? `<span class="skdur">${mmss(s.file.dur)}</span>` : ''}${done.has(s.id) ? '<span class="skok">✓ Done</span>' : ''}</div>
    <div class="vtx"><b>${esc(s.title)}</b><div class="sm mut">${sec ? esc(sec.emoji + ' ' + sec.name) + ' · ' : ''}${ago(s.created)} ago</div></div></a>`;
}

/* ---------- #skills ---------- */
async function viewSkills(sub, rest){
  const { $, esc, setHead } = H;
  if(sub === 'new') return viewForm();
  if(sub === 'edit') return viewForm(rest);
  if(sub === 'sections') return viewSections();
  setHead('Skills', 'Short drills to practise at home', '#club');
  if(!H.AUTH.uid){ $('#view').innerHTML = `<div class="narrow"><div class="cd empty"><b>Sign in to see the drills</b>Coaches post short videos for players to practise at home.<a class="btn" href="#join" style="margin-top:10px">Sign in</a></div></div>`; return }
  $('#view').innerHTML = '<div class="narrow"><div class="empty"><b>Loading…</b></div></div>';
  const [secs, all, done] = await Promise.all([sections(), skills(), myDone()]);
  const list = all.filter(forMe), cur = sub && secs.find(x => x.id === sub) ? sub : '';
  const shown = cur ? list.filter(s => s.section === cur) : list;
  const count = id => list.filter(s => s.section === id).length;
  $('#view').innerHTML = `<div class="narrow">
    ${staff() ? `<div class="row" style="gap:8px;margin-bottom:10px"><a class="btn sm" href="#skills/new">＋ Add a drill</a><a class="btn g sm" href="#skills/sections">Edit sections</a></div>` : ''}
    <div class="skchips"><a href="#skills" class="${cur ? '' : 'on'}">All <i>${list.length}</i></a>${secs.map(x => `<a href="#skills/${encodeURIComponent(x.id)}" class="${cur === x.id ? 'on' : ''}">${esc(x.emoji || '')} ${esc(x.name)} <i>${count(x.id)}</i></a>`).join('')}</div>
    ${shown.length ? `<div class="skgrid">${shown.map((s, i) => card(s, secs, done, !cur && i === 0)).join('')}</div>`
      : `<div class="cd empty"><b>No drills here yet</b>${staff() ? 'Add one with ＋ Add a drill.' : 'Your coaches will post them here.'}</div>`}
    ${list.length ? `<div class="sm mut" style="margin-top:10px">${list.filter(s => done.has(s.id)).length} of ${list.length} done. Tap a drill, practise it, then press "I did it".</div>` : ''}</div>`;
}

/* ---------- #skill/<id> ---------- */
async function viewSkill(id){
  const { $, esc, setHead } = H;
  const [s, secs] = await Promise.all([H.S.get('skills', id).catch(() => null), sections()]);
  if(!s || (s.hidden && !staff())){ setHead('Skills', '', '#skills'); $('#view').innerHTML = '<div class="narrow"><div class="cd empty"><b>That drill has gone</b><a href="#skills">All drills ›</a></div></div>'; return }
  const sec = secs.find(x => x.id === s.section);
  setHead(sec ? sec.name : 'Skills', 'Drill', sec ? '#skills/' + encodeURIComponent(sec.id) : '#skills');
  const doneKey = id + '_' + H.AUTH.uid;
  const [mine, ticks, all] = await Promise.all([H.AUTH.uid ? H.S.get('skilldone', doneKey).catch(() => null) : null,
    staff() ? H.S.list('skilldone', [['item', '==', id]]).catch(() => []) : [], skills()]);
  const same = all.filter(x => x.section === s.section && forMe(x)); const i = same.findIndex(x => x.id === id); const next = same[i + 1] || same[0];
  const dl = dlHref(s.file, s.title);
  const canTick = A.me && A.me.status === 'active';
  let byTeam = '';
  if(staff()){
    const g = {}; for(const t of ticks){ const ts = (t.teams && t.teams.length ? t.teams : ['No team']); for(const x of ts) (g[x] = g[x] || []).push(t.name) }
    byTeam = H.card(`Done it · ${ticks.length}`, Object.keys(g).length ? Object.entries(g).sort().map(([t, n]) => `<div style="padding:6px 0;border-bottom:1px solid var(--line)"><b class="sm">${esc(t)} · ${n.length}</b><div class="sm mut">${n.map(esc).join(', ')}</div></div>`).join('') : '<div class="sm mut">Nobody yet.</div>');
  }
  $('#view').innerHTML = `<div class="narrow">
    ${player(s)}
    <div class="cd"><div class="lbl">${sec ? esc(sec.emoji + ' ' + sec.name) : 'Drill'}${s.file && s.file.dur ? ' · ' + mmss(s.file.dur) : ''}</div>
      <h2 style="margin:4px 0 6px">${esc(s.title)}</h2>
      ${s.note ? `<p style="margin:0 0 8px;white-space:pre-wrap">${esc(s.note)}</p>` : ''}
      <div class="sm mut">For ${esc(audText(s))} · posted ${ago(s.created)} ago${s.by ? ' by ' + esc(s.by) : ''}</div>
      <div class="row wrap" style="gap:8px;margin-top:12px">
        ${canTick ? `<button class="btn ${mine ? 'g' : ''}" id="skDone">${mine ? '✓ Done · undo' : '✓ I did it'}</button>` : ''}
        ${s.file && s.file.key ? `<a class="btn g" href="${esc(dl)}" download>⤓ Download</a>` : s.url ? `<a class="btn g" href="${esc(safeHref(s.url))}" target="_blank" rel="noopener">Open in ${/youtu/i.test(s.url) ? 'YouTube' : /instagram/i.test(s.url) ? 'Instagram' : /tiktok/i.test(s.url) ? 'TikTok' : 'browser'} ↗</a>` : ''}
        ${next && next.id !== id ? `<a class="btn g" href="#skill/${encodeURIComponent(next.id)}">Next drill ›</a>` : ''}
      </div>
      ${s.url && !(s.file && s.file.key) ? '<div class="sm mut" style="margin-top:8px">Links can be watched here but not downloaded. Ask your coach to upload the video if you want to save it.</div>' : ''}
    </div>
    ${byTeam}
    ${staff() ? `<div class="row" style="gap:8px;margin-top:8px"><a class="btn g sm" href="#skills/edit/${encodeURIComponent(id)}">✎ Edit</a><button class="btn g sm" id="skHide">${s.hidden ? 'Show again' : 'Hide'}</button><button class="btn g sm" id="skDel" style="color:var(--no)">Delete</button></div>` : ''}
  </div>`;
  if($('#skDone')) $('#skDone').onclick = async () => {
    try { if(mine) await H.S.del('skilldone', doneKey);
      else await H.S.set('skilldone', doneKey, { item: id, uid: H.AUTH.uid, name: myName().slice(0, 40), teams: myTeams(), at: A.nowIso() });
      if(!mine) H.toast('Nice one 👏'); viewSkill(id) } catch(e){ H.toast("Couldn't save: " + (e.code || e.message), 1) } };
  if($('#skHide')) $('#skHide').onclick = async () => { await H.S.update('skills', id, { hidden: !s.hidden }).catch(e => H.toast(e.message, 1)); viewSkill(id) };
  if($('#skDel')) $('#skDel').onclick = async () => { if(!confirm('Delete this drill? The ticks stay but the drill is gone.')) return; await H.S.del('skills', id).catch(e => H.toast(e.message, 1)); location.hash = '#skills' };
}

/* ---------- #skills/new ---------- */
async function viewForm(editId){
  const { $, esc, setHead } = H;
  const old = editId ? await H.S.get('skills', editId).catch(() => null) : null;
  setHead(old ? 'Edit drill' : 'Add a drill', 'Players and parents of the teams you pick get a notification', '#skills');
  if(!staff()){ $('#view').innerHTML = '<div class="narrow"><div class="cd empty"><b>For coaches and moderators</b></div></div>'; return }
  const secs = await sections(); const teams = allTeams(); const aud = old ? old.aud : 'u';
  $('#view').innerHTML = `<div class="narrow"><div class="cd" style="display:grid;gap:10px">
    <label class="fld"><span>Title</span><input id="kT" maxlength="90" value="${esc(old ? old.title : '')}" placeholder="e.g. Two-ball dribble, 30 seconds"></label>
    <label class="fld"><span>Section</span><select id="kS">${secs.map(x => `<option value="${esc(x.id)}" ${old && old.section === x.id ? 'selected' : ''}>${esc(x.emoji + ' ' + x.name)}</option>`).join('')}</select></label>
    <label class="fld"><span>What to do (optional)</span><textarea id="kN" rows="3" maxlength="600" placeholder="e.g. 3 sets of 30 seconds each hand. Eyes up!">${esc(old ? old.note || '' : '')}</textarea></label>
    <div class="fld"><span>The video</span>
      ${old && old.file && old.file.key ? `<div class="sm">Uploaded: ${esc(old.file.name || 'video')} (choose a new file to replace it)</div>` : ''}
      <label class="drop" id="kDrop"><input type="file" id="kF" accept="video/*" hidden><b>Upload a video</b><br><span class="sm mut">From your phone or computer, up to ${MAX_MB} MB. Players can watch and download it.</span><div class="prog" hidden><i></i></div></label>
      <div class="sm mut" style="text-align:center;margin:6px 0">or</div>
      <input id="kU" type="url" placeholder="Paste a YouTube, Instagram or TikTok link (watch only, no download)" value="${esc(old && !(old.file && old.file.key) ? old.url || '' : '')}"></div>
    <div class="fld"><span>Who gets it</span>
      <div class="seg" id="kA">${[['u', 'All underage teams'], ['all', 'Whole club'], ['teams', 'Pick teams']].map(([k, l]) => `<button type="button" data-a="${k}" class="${aud === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div id="kTeams" class="row wrap" style="gap:6px;margin-top:8px;${aud === 'teams' ? '' : 'display:none'}">${teams.map(t => `<label class="chipl"><input type="checkbox" value="${esc(t)}" ${old && (old.teams || []).includes(t) ? 'checked' : ''}> ${esc(t)}</label>`).join('') || '<span class="sm mut">No teams found</span>'}</div></div>
    <button class="btn" id="kGo">${old ? 'Save changes' : 'Post drill · phones get a notification'}</button>
    <div class="sm mut">Show the drill yourself or film senior players. Don't post clips of underage players without the club's OK.</div>
  </div></div>`;
  let aSel = aud, file = null;
  $('#kA').querySelectorAll('button').forEach(b => b.onclick = () => { aSel = b.dataset.a; $('#kA').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); $('#kTeams').style.display = aSel === 'teams' ? '' : 'none' });
  $('#kF').onchange = e => { file = e.target.files[0] || null; if(file){ if(file.size > MAX_MB * 1e6){ file = null; return H.toast(`That file is over ${MAX_MB} MB. Trim it or film at 1080p.`, 1) }
    $('#kDrop').querySelector('b').textContent = '🎬 ' + file.name; $('#kU').value = '' } };
  $('#kGo').onclick = async () => {
    const title = $('#kT').value.trim(), url = $('#kU').value.trim(), teams = [...$('#kTeams').querySelectorAll('input:checked')].map(i => i.value);
    if(!title) return H.toast('Add a title', 1);
    if(!file && !url && !(old && old.file && old.file.key)) return H.toast('Upload a video or paste a link', 1);
    if(url && !okUrl(url)) return H.toast('Paste the full https:// link', 1);
    if(aSel === 'teams' && !teams.length) return H.toast('Pick at least one team', 1);
    const btn = $('#kGo'); btn.disabled = true; const bar = $('#kDrop .prog'), fill = $('#kDrop .prog i');
    try {
      let f = url ? null : (old && old.file) || null;
      if(file){ btn.textContent = 'Uploading…'; bar.hidden = false;
        const up = await putFile(file, file.name, p => { fill.style.width = Math.round(p * 90) + '%' });
        const th = await videoThumb(file); let thumb = '';
        if(th && th.blob) thumb = (await putFile(th.blob, file.name.replace(/\.\w+$/, '') + '-thumb.jpg')).url;
        fill.style.width = '100%';
        f = { url: up.url, key: up.key, thumb, name: file.name, size: file.size, dur: th ? Math.round(th.dur) : 0, type: file.type || '' } }
      const doc = { title, note: $('#kN').value.trim(), section: $('#kS').value, url: f ? '' : url, file: f, aud: aSel, teams: aSel === 'teams' ? teams : [],
        by: myName(), byUid: H.AUTH.uid || '', created: old ? old.created : A.nowIso(), hidden: old ? !!old.hidden : false };
      const id = old ? old.id : await H.S.add('skills', doc);
      if(old) await H.S.set('skills', old.id, doc);
      H.toast(old ? 'Saved' : 'Drill posted'); location.hash = '#skill/' + encodeURIComponent(id);
    } catch(e){ console.error(e); btn.disabled = false; btn.textContent = old ? 'Save changes' : 'Post drill · phones get a notification'; bar.hidden = true; H.toast("Couldn't post: " + (e.code || e.message), 1) }
  };
}

/* ---------- #skills/sections ---------- */
async function viewSections(){
  const { $, esc, setHead } = H;
  setHead('Skill sections', 'Name them how your coaches teach', '#skills');
  if(!staff()){ $('#view').innerHTML = '<div class="narrow"><div class="cd empty"><b>For coaches and moderators</b></div></div>'; return }
  let secs = await sections();
  const draw = () => { $('#view').innerHTML = `<div class="narrow"><div class="cd" style="display:grid;gap:8px">
    ${secs.map((x, i) => `<div class="row" style="gap:6px" data-i="${i}"><input class="ske" value="${esc(x.emoji || '')}" maxlength="4" style="width:58px;text-align:center"><input class="skn f" value="${esc(x.name)}" maxlength="30"><button class="btn g sm" data-up="${i}" ${i ? '' : 'disabled'}>↑</button><button class="btn g sm" data-rm="${i}">✕</button></div>`).join('')}
    <button class="btn g sm" id="skAdd" style="justify-self:start">＋ Add a section</button>
    <button class="btn" id="skSave">Save sections</button>
    <div class="sm mut">Removing a section doesn't delete its drills; they show under All.</div></div></div>`;
    const read = () => { $('#view').querySelectorAll('[data-i]').forEach(r => { const x = secs[+r.dataset.i]; x.emoji = r.querySelector('.ske').value.trim(); x.name = r.querySelector('.skn').value.trim() }) };
    $('#skAdd').onclick = () => { read(); secs.push({ id: 's' + rid().slice(0, 5), name: '', emoji: '🏀' }); draw() };
    $('#view').querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { read(); secs.splice(+b.dataset.rm, 1); draw() });
    $('#view').querySelectorAll('[data-up]').forEach(b => b.onclick = () => { read(); const i = +b.dataset.up; [secs[i - 1], secs[i]] = [secs[i], secs[i - 1]]; draw() });
    $('#skSave').onclick = async () => { read(); secs = secs.filter(x => x.name);
      try { const old = await H.S.list('skillsecs').catch(() => []);
        for(const o of old) if(!secs.some(x => x.id === o.id)) await H.S.del('skillsecs', o.id);
        for(const [i, x] of secs.entries()) await H.S.set('skillsecs', x.id, { name: x.name, emoji: x.emoji || '', order: i });
        H.toast('Sections saved'); location.hash = '#skills' } catch(e){ H.toast("Couldn't save: " + (e.code || e.message), 1) } };
  };
  draw();
}

/* ---------- #video/<id>: Watch videos inside the app ---------- */
async function viewVideo(id){
  const { $, esc, setHead } = H;
  setHead('Watch', '', '#watch');
  const v = await H.S.get('videos', id).catch(() => null);
  if(!v || v.hidden){ $('#view').innerHTML = '<div class="narrow"><div class="cd empty"><b>That video has gone</b><a href="#watch">All videos ›</a></div></div>'; return }
  const k = 'eanna-hub-tap-' + id;
  if(!sessionStorage.getItem(k)){ sessionStorage.setItem(k, '1'); H.S.update('videos', id, { taps: (v.taps || 0) + 1 }).catch(() => {}) }
  $('#view').innerHTML = `<div class="narrow">${player(v)}
    <div class="cd"><h2 style="margin:0 0 6px">${esc(v.title)}</h2><div class="sm mut">${v.team ? esc(v.team) + ' · ' : ''}${ago(v.created)} ago</div>
    ${v.sponsor ? `<div class="vsp" style="margin-top:8px">Presented by ${v.sponsorUrl ? `<a href="${esc(safeHref(v.sponsorUrl))}" target="_blank" rel="noopener"><b>${esc(v.sponsor)}</b></a>` : `<b>${esc(v.sponsor)}</b>`}</div>` : ''}
    <div class="row" style="gap:8px;margin-top:10px"><a class="btn g sm" href="${esc(safeHref(v.url))}" target="_blank" rel="noopener">Open in ${/youtu/i.test(v.url) ? 'YouTube' : /instagram/i.test(v.url) ? 'Instagram' : /tiktok/i.test(v.url) ? 'TikTok' : 'browser'} ↗</a><a class="btn g sm" href="#watch">All videos</a></div></div></div>`;
}

/* ---------- home strip: newest drill for me ---------- */
async function strip(){
  if(!H.AUTH.uid) return; const view = H.$('#view'); if(!view || view.querySelector('#skStrip')) return;
  const [all, secs, done] = await Promise.all([skills(), sections(), myDone()]);
  const s = all.filter(forMe).filter(x => !done.has(x.id))[0]; if(!s) return;
  const html = `<div class="cd" id="skStrip"><div class="row sp"><div class="lbl">🏀 Drill to practise</div><a class="sm" href="#skills">All drills ›</a></div><div style="margin-top:8px">${card(s, secs, done)}</div></div>`;
  const first = view.querySelector('.split > div') || view.querySelector('.wood') || view.firstElementChild;
  if(!first || view.querySelector('#skStrip')) return;
  if(first.matches('.split > div')) first.insertAdjacentHTML('afterbegin', html); else first.insertAdjacentHTML('afterend', html);
}

PLUG.push({
  routes: ['skills', 'skill', 'video'], tab: 'club',
  async start(){
    H = window.Hub; A = window.HubAccounts;
    H.V.skills = (sub, rest) => viewSkills(sub, rest);
    H.V.skill = id => viewSkill(id);
    H.V.video = id => viewVideo(id);
    const home = H.V.home; H.V.home = (...a) => { const r = home(...a); Promise.resolve(r).then(() => strip()).catch(e => console.warn('skills', e)); return r };
    const club = H.V.club; H.V.club = (...a) => Promise.resolve(club(...a)).then(() => {
      const row = H.$('#wsRow'); if(row && !row.querySelector('[href="#skills"]')) row.insertAdjacentHTML('afterbegin', '<a class="btn sm" href="#skills">🏀 Skills</a>') });
  }
});
window.HubPlayer = { player, embedSrc };
})();
