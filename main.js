/* Démarrage. */
'use strict';
applyTheme();
/* hauteur réellement visible (iOS : 100vh inclut les barres du navigateur) → variable CSS --vh */
const setVh = () => document.documentElement.style.setProperty('--vh', (window.innerHeight * 0.01) + 'px');
setVh(); window.addEventListener('resize', setVh); window.addEventListener('orientationchange', () => setTimeout(setVh, 200));
if (!location.hash) history.replaceState(null, '', '#/menu');
const purged = Sync.enabled() ? 0 : purgeExpired();   // synchronisé : l'effacement attend d'avoir reçu les nouveautés (voir sync.js)
render();
flush();
if (purged) toast(`${purged} élément${purged > 1 ? 's' : ''} arrivé${purged > 1 ? 's' : ''} au bout de sa durée d’archivage ${purged > 1 ? 'ont été effacés' : 'a été effacé'}.`);
// l'app peut rester ouverte des jours (PWA) : on re-vérifie quand elle revient au premier plan
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (!Sync.enabled() && purgeExpired()) render(); checkProposals(); } });
checkProposals();   // « à la demande » : propose les suppressions arrivées à échéance
Sync.start();
if ('serviceWorker' in navigator) {
  // updateViaCache:'none' : sw.js n'est jamais lu depuis le cache HTTP ; on le re-vérifie aussi à chaque retour au premier plan (iPhone : la PWA reste ouverte des jours)
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {}));
}
