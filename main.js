/* Démarrage. */
'use strict';
applyTheme();
/* hauteur réellement visible (iOS : 100vh inclut les barres du navigateur) → variable CSS --vh */
const setVh = () => document.documentElement.style.setProperty('--vh', (window.innerHeight * 0.01) + 'px');
setVh(); window.addEventListener('resize', setVh); window.addEventListener('orientationchange', () => setTimeout(setVh, 200));
if (!location.hash) history.replaceState(null, '', '#/menu');
const purged = Sync.enabled() ? 0 : purgeExpired();   // synchronisé : la suppression attend d'avoir reçu les nouveautés (voir sync.js)
render();
flush();
restoreKeys();
Mfa.onLoad();
if (purged) toast(purgedMessage(purged));
// l'app peut rester ouverte des jours (PWA) : on re-vérifie quand elle revient au premier plan
document.addEventListener('visibilitychange', () => {
  if (document.hidden || Sync.enabled()) return;
  const n = purgeExpired();
  if (n) { render(); toast(purgedMessage(n)); }
});
Sync.start();
if ('serviceWorker' in navigator) {
  // updateViaCache:'none' : sw.js n'est jamais lu depuis le cache HTTP ; on le re-vérifie aussi à chaque retour au premier plan
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {}));
}
