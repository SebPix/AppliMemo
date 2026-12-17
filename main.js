/* Démarrage. */
'use strict';
applyTheme();
if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) document.documentElement.classList.add('ios');   // volume non réglable par programme
/* hauteur réellement visible (iOS : 100vh inclut les barres du navigateur) → variable CSS --vh */
const setVh = () => document.documentElement.style.setProperty('--vh', (window.innerHeight * 0.01) + 'px');
setVh(); window.addEventListener('resize', setVh); window.addEventListener('orientationchange', () => setTimeout(setVh, 200));
if (!location.hash) history.replaceState(null, '', '#/menu');
ensureVocBinder();
const splitVoc = splitVoiceNotes();
render();
flush();
restoreKeys();
Mfa.onLoad();
if (!Sync.enabled()) dueCheck();   // notes éphémères arrivées à échéance : une fenêtre les propose (synchronisé : on attend d'avoir reçu les nouveautés, voir sync.js)
if (splitVoc) toast(`${splitVoc} vocal${splitVoc > 1 ? 'aux' : ''} séparé${splitVoc > 1 ? 's' : ''} en documents distincts (copie de sécurité gardée).`);
// l'app peut rester ouverte des jours (PWA) : on re-vérifie quand elle revient au premier plan
document.addEventListener('visibilitychange', () => {
  if (document.hidden || Sync.enabled()) return;
  dueCheck();
});
Sync.start();
if ('serviceWorker' in navigator) {
  // updateViaCache:'none' : sw.js n'est jamais lu depuis le cache HTTP ; on le re-vérifie aussi à chaque retour au premier plan
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {}));
}
