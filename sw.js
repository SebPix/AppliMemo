// Service worker : fonctionnement hors-ligne (cache d'abord, mise à jour en arrière-plan).
const CACHE = 'applimemo-v158';
const SDK_CACHE = 'applimemo-sdk';   // fichiers Firebase (gstatic), versionnés dans leur adresse : conservés d'une version de l'appli à l'autre
const ASSETS = ['./', 'index.html', 'styles.css', 'core.js', 'config.js', 'sync-core.js', 'sync.js', 'vault.js', 'app.js', 'rich.js', 'journee.js', 'lists.js', 'notes.js', 'voice.js', 'quickadd.js', 'library.js', 'gcal.js', 'settings.js', 'swipe.js', 'amelio.js', 'main.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // uniquement les caches d'AppliMémo : d'autres applis partagent la même adresse (sebpix.github.io)
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('applimemo') && k !== CACHE && k !== SDK_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {   // nécessaire pour ouvrir l'appli hors ligne avec la synchro
    e.respondWith(caches.open(SDK_CACHE).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => {
    const net = fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => hit);
    return hit || net;
  }));
});
