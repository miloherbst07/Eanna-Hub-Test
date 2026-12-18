// Éanna Hub service worker: lets the hub install as an app and open offline.
// Pages and data come from the network first; the last copy is used when there's no signal.
const CACHE = 'eanna-hub-v8-test';
const SHELL = ['./', 'index.html', 'css/hub.css', 'js/config.js', 'js/store.js', 'js/social.js', 'js/news.js', 'js/community.js', 'js/club.js', 'js/teams.js', 'js/watch.js', 'js/skills.js', 'js/app.js', 'assets/crest.png', 'assets/crest-dark.png', 'assets/icon-192.png', 'manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting() });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())) });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if(e.request.method !== 'GET' || u.origin !== location.origin) return;     // Firebase, fonts etc. go straight to the network
  e.respondWith(fetch(e.request).then(r => { if(r.ok){ const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)) } return r })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
self.addEventListener('notificationclick', e => { e.notification.close(); const link = (e.notification.data && e.notification.data.link) || '#club';
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => { const c = cs[0]; if(c){ c.navigate('./' + link); return c.focus() } return self.clients.openWindow('./' + link) })) });
// Push from the club's notification sender (tools/send_push.py)
self.addEventListener('push', e => { let d = {}; try { d = e.data.json() } catch(_){ d = { body: e.data && e.data.text() } }
  const n = d.notification || d; e.waitUntil(self.registration.showNotification(n.title || 'Éanna Hub', { body: n.body || '', icon: 'assets/icon-192.png', badge: 'assets/icon-192.png', tag: d.tag || n.tag || undefined, data: { link: (d.data && d.data.link) || n.link || '#club' } })) });
