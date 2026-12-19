// Service worker : fonctionnement hors-ligne (cache d'abord, mise à jour en arrière-plan).
// Les noms de cache ne commencent pas par « applimemo » : la 1.1.7, servie à la même adresse, les effacerait.
const CACHE = 'am121-v108';
const SDK_CACHE = 'am121-sdk';   // fichiers Firebase (gstatic), versionnés dans leur adresse
const ASSETS = ['./', 'index.html', 'styles.css', 'core.js', 'config.js', 'sync-core.js', 'vault.js', 'cal-core.js', 'periodes.js', 'app.js', 'duree.js', 'echeances.js', 'rich.js', 'annuler.js', 'affichage.js', 'clavier.js', 'fiches.js', 'coffre.js', 'mdp.js', 'mfa.js', 'voice.js', 'notes.js', 'datees.js', 'memotypes.js', 'classeurs.js', 'ajouts.js', 'quickadd.js', 'library.js', 'gcal.js', 'calendrier.js', 'settings.js', 'partage.js', 'swipe.js', 'glisser.js', 'rowswipe.js', 'amelio.js', 'sync.js', 'main.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  // cache: 'reload' : fichiers pris sur le serveur, pas dans le cache HTTP (sinon on pourrait mélanger deux versions)
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('am121') && k !== CACHE && k !== SDK_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {   // nécessaire pour ouvrir l'appli hors ligne avec la synchro
    e.respondWith(caches.open(SDK_CACHE).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true }).then(hit => {
    const net = fetch(e.request).then(r => {
      if (r.ok) c.put(e.request, r.clone());
      return r;
    }).catch(() => hit);
    return hit || net;
  })));
});
