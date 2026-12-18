// Data layer. Two back ends with the same functions:
//  - Demo: localStorage in this browser (used when HUB_CONFIG.firebase is null)
//  - Firebase: Firestore + Google sign-in (free Spark plan, no Storage needed)
//
// Collections
//  settings/public      { underage: {"u11-12":"results","u13-16":"first","u17-20":"full"} }
//  private/club         { code }                                       moderators with "settings"
//  members/{email}      { name, owner, roles:[roleId], teams:[team], perms:{task:'all'|'teams'} }  perms are worked out from roles
//  settings/roles       { roles: { roleId: { name, scope:'all'|'teams', perms:{task:true} } } }   public read
//  admins/{email}       legacy owner entry ({ role:'owner' }) from the first setup
//  rosters/{teamKey}    { team, players:[{no,name,hidden}] }            moderators only
//  submissions/{id}     { status, team, gameKey, lines, potg, ... }     anyone with the club code can create
//  boxscores/{gameKey}  { team, sex, lines, potg, mode, ... }           public, written on approve
//  fixtures/{gameKey}   { d, tm, v, status, note } or { added:true, ... } public, moderators with "fixtures"
(function(){
const CFG = window.HUB_CONFIG || {};
const LS = 'eanna-hub-demo-v1';
const ls = {
  load(){ try{ return JSON.parse(localStorage.getItem(LS)) || null }catch(e){ return null } },
  save(d){ try{ localStorage.setItem(LS, JSON.stringify(d)) }catch(e){ console.warn('save failed', e) } }
};
const DEFAULT_SETTINGS = { underage: { 'u11-12':'results', 'u13-16':'first', 'u17-20':'full' } };
// Every task the hub has. The third value: 1 = can be limited to a member's own teams.
const TASKS = [['sendSheets','Send score-sheets',1],['approveSheets','Check & approve score-sheets',0],['editFixtures','Edit fixtures & add games',1],['rosters','Rosters & hide players',0],['underage','Underage settings',0],['carousel','Make carousels',0],['settings','Backups & site settings',0],['members','Add members & choose their roles',0],['accounts','Approve accounts, teams & photos',0],['moderate','Moderate posts & the community',0],['postArticles','Post articles & tech updates',0],['events','Events & club notices',0],['dashboard','Club dashboard',0]];
const DEFAULT_ROLES = {
  coach:     { name:'Coach',        scope:'teams', perms:{ sendSheets:true, editFixtures:true } },
  manager:   { name:'Team manager', scope:'teams', perms:{ sendSheets:true, editFixtures:true } },
  moderator: { name:'Moderator',    scope:'all',   perms:{ sendSheets:true, approveSheets:true, editFixtures:true, rosters:true, underage:true, carousel:true, settings:true, members:true, accounts:true, moderate:true, postArticles:true, events:true, dashboard:true }, ownerOnly:true },
  committee: { name:'Committee',    scope:'all',   perms:{ events:true, dashboard:true } },
  media:     { name:'Media team',   scope:'all',   perms:{ carousel:true, postArticles:true } }
};
const ALL = Object.fromEntries(TASKS.map(t => [t[0], 'all']));
function effective(member, roles){
  const out = {};
  (member.roles || []).forEach(r => { const role = roles[r]; if(!role) return;
    TASKS.forEach(([t,, scopable]) => { if(role.perms && role.perms[t]){ const v = scopable && role.scope === 'teams' ? 'teams' : 'all'; out[t] = out[t] === 'all' ? 'all' : v } }) });
  return out;
}
const meFrom = (email, name, m) => {
  if(!m) return { admin:false, member:false, owner:false, email, name, perms:{}, teams:[], roles:[] };
  const owner = !!m.owner; const perms = owner ? ALL : (m.perms || {});
  return { admin: owner || Object.keys(perms).length > 0, member:true, owner, email, name: m.name || name, perms, teams: m.teams || [], roles: m.roles || [] };
};
const withUid = (me, uid) => ({ ...me, uid: me.email ? uid : null });
const NEW_TASKS = ['accounts','moderate','postArticles','events','dashboard'];
function withNewTasks(roles){
  let changed = false;
  Object.entries(DEFAULT_ROLES).forEach(([id, def]) => { const r = roles[id]; if(!r) return; r.perms = r.perms || {};
    NEW_TASKS.forEach(t => { if(def.perms[t] && r.perms[t] === undefined && !(r.seen || []).includes(t)){ r.perms[t] = true; changed = true } }); r.seen = [...new Set([...(r.seen || []), ...NEW_TASKS])] });
  return changed;
}
window.HubRoles = { TASKS, DEFAULT_ROLES, effective, withNewTasks };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);

/* ---------- demo back end ---------- */
function demoStore(){
  let db = ls.load();
  if(!db){ db = { settings: DEFAULT_SETTINGS, club:{ code: CFG.demoClubCode || 'EANNA26' }, rosters:{}, submissions:{}, boxscores:{}, fixtures:{}, seeded:false }; }
  db.fixtures = db.fixtures || {};
  db.members = db.members || { 'demo-admin': { name:'You (demo)', owner:true, roles:[], teams:[] } };
  db.roles = db.roles || JSON.parse(JSON.stringify(DEFAULT_ROLES));
  if(withNewTasks(db.roles)) Object.values(db.members).forEach(m => { m.perms = effective(m, db.roles) });
  db.docs = db.docs || {};
  const persist = () => ls.save(db);
  const col = n => (db.docs[n] = db.docs[n] || {});
  const clone = x => x == null ? x : JSON.parse(JSON.stringify(x));
  const match = (x, w) => (w || []).every(([f, op, v]) => { const a = x[f];
    return op === '==' ? a === v : op === '!=' ? a !== v : op === 'in' ? v.includes(a) : op === 'array-contains' ? (a || []).includes(v) : op === '>=' ? a >= v : op === '<=' ? a <= v : op === '>' ? a > v : op === '<' ? a < v : true });
  let me = meFrom(null, '', null); const listeners = [];
  try { const who = sessionStorage.getItem('eanna-hub-demo-admin'); if(who) me = withUid(meFrom(who === '1' ? 'demo-admin' : who, '', db.members[who === '1' ? 'demo-admin' : who]), 'u_' + (who === '1' ? 'demo-admin' : who)) } catch(e){}
  const emit = () => { try { me.email ? sessionStorage.setItem('eanna-hub-demo-admin', me.email) : sessionStorage.removeItem('eanna-hub-demo-admin') } catch(e){} listeners.forEach(f => f({ ...me })) };
  return {
    mode: 'demo', uid,
    // generic documents (community, accounts, news...)
    async list(n, where){ return Object.entries(col(n)).map(([id, v]) => ({ id, ...clone(v) })).filter(x => match(x, where)) },
    live(n, where, cb){ const f = async () => cb(await this.list(n, where)); f(); const t = setInterval(f, 6000); return () => clearInterval(t) },
    async get(n, id){ const v = col(n)[id]; return v ? { id, ...clone(v) } : null },
    async set(n, id, v){ col(n)[id] = clone(v); persist() },
    async update(n, id, v){ if(!col(n)[id]) throw new Error('not-found'); col(n)[id] = { ...col(n)[id], ...clone(v) }; persist() },
    async add(n, v){ const id = uid(); col(n)[id] = clone(v); persist(); return id },
    async del(n, id){ delete col(n)[id]; persist() },
    now(){ return new Date().toISOString() },
    // demo only: sign in as a test person (any email), with no club role unless they're in Members
    async signInAs(email){ me = withUid(meFrom(email, '', db.members[email]), 'u_' + email); emit() },
    async getSettings(){ return db.settings || DEFAULT_SETTINGS },
    async setSettings(s){ db.settings = s; persist() },
    async getClubCode(){ return db.club.code },
    async setClubCode(c){ db.club.code = c; persist() },
    async getRoster(team){ return db.rosters[team] || { team, players: [] } },
    async listRosters(){ return Object.values(db.rosters) },
    async saveRoster(team, players){ db.rosters[team] = { team, players }; persist() },
    async submitSheet(sub){
      const p = me.perms.sendSheets; if(!p || (p === 'teams' && !me.teams.includes(sub.team))) throw new Error('permission');
      sub.byEmail = me.email;
      const id = uid(); db.submissions[id] = { ...sub, id, status:'pending', created: new Date().toISOString() }; persist(); return id;
    },
    async listSubmissions(){ return Object.values(db.submissions).sort((a,b)=>b.created.localeCompare(a.created)) },
    async getSubmission(id){ return db.submissions[id] || null },
    async updateSubmission(id, patch){ db.submissions[id] = { ...db.submissions[id], ...patch }; persist() },
    async deleteSubmission(id){ delete db.submissions[id]; persist() },
    async listBoxscores(){ return Object.values(db.boxscores) },
    async putBoxscore(key, box){ db.boxscores[key] = box; persist() },
    async deleteBoxscore(key){ delete db.boxscores[key]; persist() },
    async listFixtureEdits(){ return Object.entries(db.fixtures).map(([key, v]) => ({ key, ...v })) },
    async putFixtureEdit(key, v){ db.fixtures[key] = v; persist() },
    async deleteFixtureEdit(key){ delete db.fixtures[key]; persist() },
    async getRoles(){ return db.roles },
    async saveRoles(roles){ db.roles = roles; Object.entries(db.members).forEach(([e, m]) => { m.perms = effective(m, roles) }); persist() },
    async listMembers(){ return Object.entries(db.members).map(([email, v]) => ({ email, ...v })) },
    async putMember(email, v){ db.members[email] = { ...v, perms: effective(v, db.roles) }; persist(); if(email === me.email){ me = withUid(meFrom(email, me.name, db.members[email]), me.uid); emit() } },
    async deleteMember(email){ delete db.members[email]; persist() },
    // demo only: see the hub as one of your members
    async viewAs(email){ me = withUid(meFrom(email, '', db.members[email]), 'u_' + email); emit() },
    onAuth(fn){ listeners.push(fn); fn({ ...me }) },
    async signIn(){ me = withUid(meFrom('demo-admin', 'You (demo)', db.members['demo-admin']), 'u_demo-admin'); emit() },
    async signOut(){ me = meFrom(null, '', null); emit() },
    isSeeded(){ return db.seeded },
    markSeeded(){ db.seeded = true; persist() },
    async exportAll(){ return JSON.parse(JSON.stringify(db)) },
    async resetDemo(){ localStorage.removeItem(LS); location.reload() }
  };
}

/* ---------- Firebase back end ---------- */
async function firebaseStore(conf){
  const V = '10.12.2';
  const [{ initializeApp }, A, F] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`)
  ]);
  const app = initializeApp(conf);
  const auth = A.getAuth(app);
  const db = F.getFirestore(app);
  const d = (...p) => F.doc(db, ...p);
  const all = async (name) => (await F.getDocs(F.collection(db, name))).docs.map(x => ({ id: x.id, ...x.data() }));
  let me = meFrom(null, '', null); const listeners = [];
  A.getRedirectResult(auth).catch(e => console.warn("sign-in", e.code));
  A.onAuthStateChanged(auth, async (u) => {
    me = withUid(meFrom(u ? u.email : null, u ? (u.displayName || '') : '', null), u ? u.uid : null);
    if(u){ try {
      const ms = await F.getDoc(d('members', u.email));
      if(ms.exists()) me = withUid(meFrom(u.email, u.displayName || '', ms.data()), u.uid);
      else { const a = await F.getDoc(d('admins', u.email)).catch(() => null);
        if(a && a.exists() && a.data().role === 'owner'){ // first setup: copy the owner entry into members
          const m = { name: a.data().name || u.displayName || '', owner:true, roles:[], teams:[], perms:{} };
          await F.setDoc(d('members', u.email), m).catch(() => {}); me = withUid(meFrom(u.email, u.displayName || '', m), u.uid) } }
    } catch(e){ console.warn('member', e) } }
    listeners.forEach(f => f({ ...me }));
  });
  const safeKey = k => encodeURIComponent(k).replace(/\./g,'%2E');
  return {
    mode: 'live', uid,
    async token(){ return auth.currentUser ? auth.currentUser.getIdToken() : '' },
    project: conf.projectId,
    // generic documents (community, accounts, news...)
    async list(n, where){ let q = F.collection(db, n); if(where && where.length) q = F.query(q, ...where.map(([f, op, v]) => F.where(f, op, v)));
      return (await F.getDocs(q)).docs.map(x => ({ id: x.id, ...x.data() })) },
    live(n, where, cb){ let q = F.collection(db, n); if(where && where.length) q = F.query(q, ...where.map(([f, op, v]) => F.where(f, op, v)));
      return F.onSnapshot(q, s => cb(s.docs.map(x => ({ id: x.id, ...x.data() }))), e => console.warn('live', n, e.code)) },
    async get(n, id){ const x = await F.getDoc(d(n, id)); return x.exists() ? { id, ...x.data() } : null },
    async set(n, id, v){ await F.setDoc(d(n, id), v) },
    async update(n, id, v){ await F.updateDoc(d(n, id), v) },
    async add(n, v){ return (await F.addDoc(F.collection(db, n), v)).id },
    async del(n, id){ await F.deleteDoc(d(n, id)) },
    now(){ return new Date().toISOString() },
    async getSettings(){ const s = await F.getDoc(d('settings','public')); return s.exists() ? s.data() : DEFAULT_SETTINGS },
    async setSettings(s){ await F.setDoc(d('settings','public'), { ...s, updated: F.serverTimestamp() }) },
    async getClubCode(){ const s = await F.getDoc(d('private','club')); return s.exists() ? s.data().code : '' },
    async setClubCode(code){ await F.setDoc(d('private','club'), { code }) },
    async getRoster(team){ const s = await F.getDoc(d('rosters', safeKey(team))); return s.exists() ? s.data() : { team, players: [] } },
    async listRosters(){ return all('rosters') },
    async saveRoster(team, players){ await F.setDoc(d('rosters', safeKey(team)), { team, players }) },
    async submitSheet(sub){
      const ref = await F.addDoc(F.collection(db,'submissions'), { ...sub, byEmail: me.email, status:'pending', created: new Date().toISOString() });
      return ref.id;
    },
    async listSubmissions(){ return (await all('submissions')).sort((a,b)=>(b.created||'').localeCompare(a.created||'')) },
    async getSubmission(id){ const s = await F.getDoc(d('submissions', id)); return s.exists() ? { id, ...s.data() } : null },
    async updateSubmission(id, patch){ await F.updateDoc(d('submissions', id), patch) },
    async deleteSubmission(id){ await F.deleteDoc(d('submissions', id)) },
    async listBoxscores(){ return all('boxscores') },
    async putBoxscore(key, box){ await F.setDoc(d('boxscores', safeKey(key)), box) },
    async deleteBoxscore(key){ await F.deleteDoc(d('boxscores', safeKey(key))) },
    async listFixtureEdits(){ return (await all('fixtures')).map(x => ({ ...x, key: x.key || decodeURIComponent(x.id) })) },
    async putFixtureEdit(key, v){ await F.setDoc(d('fixtures', safeKey(key)), { ...v, key }) },
    async deleteFixtureEdit(key){ await F.deleteDoc(d('fixtures', safeKey(key))) },
    async getRoles(){ const r = await F.getDoc(d('settings','roles')); const roles = r.exists() ? r.data().roles : JSON.parse(JSON.stringify(DEFAULT_ROLES));
      if(r.exists() && withNewTasks(roles) && me.owner) await this.saveRoles(roles).catch(e => console.warn('roles', e));   // the owner moves new tasks in once
      return roles },
    async saveRoles(roles){ await F.setDoc(d('settings','roles'), { roles });
      for(const m of await all('members')) await F.updateDoc(d('members', m.id), { perms: effective(m, roles) }) },
    async listMembers(){ return (await all('members')).map(x => ({ email: x.id, ...x })) },
    async putMember(email, v){ const roles = await this.getRoles(); const e = email.trim().toLowerCase(); const doc = { name: v.name || '', owner: !!v.owner, roles: v.roles || [], teams: v.teams || [], perms: effective(v, roles) };
      await F.setDoc(d('members', e), doc); if(e === me.email){ me = withUid(meFrom(e, me.name, doc), me.uid); listeners.forEach(f => f({ ...me })) } },
    async deleteMember(email){ await F.deleteDoc(d('members', email)) },
    onAuth(fn){ listeners.push(fn); fn({ ...me }) },
    async signIn(){
      const prov = new A.GoogleAuthProvider(); prov.setCustomParameters({ prompt:'select_account' });
      // Redirect sign-in only works when the sign-in helper is on this site's own domain (see config.js)
      const sameSite = conf.authDomain === location.hostname;
      const installed = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
      if(sameSite && installed) return A.signInWithRedirect(auth, prov);     // home-screen apps can't do pop-ups
      try { await A.signInWithPopup(auth, prov) }
      catch(e){
        const blocked = ['auth/popup-blocked','auth/cancelled-popup-request','auth/operation-not-supported-in-this-environment'].includes(e.code);
        if(blocked && sameSite) return A.signInWithRedirect(auth, prov);
        if(blocked) throw Object.assign(new Error(installed ? 'Sign-in from the home-screen app is coming soon. Open the hub in Safari or Chrome to sign in for now.' : 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.'), { code: 'popup-blocked' });
        if(e.code === 'auth/popup-closed-by-user') throw Object.assign(new Error('The sign-in window was closed before you finished.'), { code: 'closed' });
        throw e;
      }
    },
    async signOut(){ await A.signOut(auth) },
    isSeeded(){ return true }, markSeeded(){},
    async exportAll(){ const out = {}; for(const n of ['rosters','submissions','boxscores','fixtures','members']) out[n] = await all(n); out.settings = await this.getSettings(); return out },
    async resetDemo(){}
  };
}

window.HubStore = {
  async init(){
    if(CFG.firebase){
      try{ return await firebaseStore(CFG.firebase) }
      catch(e){ console.error('Firebase failed', e);
        // Never pretend: without the database nothing you post would be saved, so say so and offer a retry
        if(!/[?&]demo/.test(location.search)){
          const b = document.createElement('div');
          b.setAttribute('role', 'alert');
          b.style.cssText = 'position:fixed;left:12px;right:12px;top:12px;z-index:9999;background:#b3261e;color:#fff;padding:12px 14px;border-radius:12px;font:600 15px/1.35 Inter,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.25)';
          b.innerHTML = "Can't reach the Éanna Hub right now. Check your connection. Nothing you post will be saved until it's back. <button style='margin-left:8px;background:#fff;color:#b3261e;border:0;border-radius:8px;padding:5px 10px;font-weight:800' onclick='location.reload()'>Try again</button>";
          (document.body ? Promise.resolve() : new Promise(r => addEventListener('DOMContentLoaded', r))).then(() => document.body.appendChild(b));
          const st = demoStore(); st.mode = 'offline'; ['set','update','add','del','putMember','saveRoles','signIn','signInAs','setSettings','saveRoster','submit'].forEach(k => { if(st[k]) st[k] = async () => { throw new Error('offline: not saved') } });
          return st;
        } }
    }
    return demoStore();
  }
};
})();
