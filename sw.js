// Service worker : fonctionnement hors-ligne (cache d'abord, mise à jour en arrière-plan).
// Les noms de cache ne commencent pas par « applimemo » : la 1.1.7, servie à la même adresse, les effacerait.
// La version Développement est publiée dans dev/ : même fichier, mais ses propres caches (préfixe différent, jamais touchés par l'autre).
const DEV = /\/dev\/sw\.js$/.test(self.location.pathname);
const PREFIX = DEV ? 'amdev121' : 'am121';
const VERSION = 'v113';   // remplacé à la publication par le numéro du commit (.github/publier.sh) : plus besoin de le changer à la main
const CACHE = `${PREFIX}-${VERSION}`;
const SDK_CACHE = 'am121-sdk';   // fichiers Firebase (gstatic), versionnés dans leur adresse ; communs aux deux versions
const ASSETS = ['./', 'index.html', 'styles.css', 'dev.js', 'core.js', 'config.js', 'sync-core.js', 'vault.js', 'cal-core.js', 'periodes.js', 'app.js', 'duree.js', 'echeances.js', 'rich.js', 'annuler.js', 'affichage.js', 'clavier.js', 'fiches.js', 'coffre.js', 'mdp.js', 'mfa.js', 'voice.js', 'notes.js', 'datees.js', 'memotypes.js', 'classeurs.js', 'ajouts.js', 'quickadd.js', 'library.js', 'gcal.js', 'calendrier.js', 'settings.js', 'partage.js', 'swipe.js', 'glisser.js', 'rowswipe.js', 'amelio.js', 'sync.js', 'main.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  // cache: 'reload' : fichiers pris sur le serveur, pas dans le cache HTTP (sinon on pourrait mélanger deux versions)
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE && k !== SDK_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {   // nécessaire pour ouvrir l'appli hors ligne avec la synchro
    e.respondWith(caches.open(SDK_CACHE).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  if (url.origin !== location.origin) return;
  if (!DEV && url.pathname.startsWith(new URL('dev/', self.registration.scope).pathname)) return;   // la version Développement se sert elle-même
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true }).then(hit => {
    const net = fetch(e.request).then(r => {
      if (r.ok) c.put(e.request, r.clone());
      return r;
    }).catch(() => hit);
    return hit || net;
  })));
});
