/* AppliMémo — mode « Développement ». À charger AVANT tous les autres fichiers (index.html).
 * La copie de test est publiée dans le dossier dev/ du site (voir .github/publier.sh) ; l'appli y reconnaît son adresse :
 *  - données séparées de la version en ligne (qui partage pourtant la même adresse de site) : toute clé localStorage et toute base
 *    IndexedDB est préfixée « dev. ». Exception : la session de connexion Firebase (clés et bases « firebase… »), commune, pour ne pas
 *    avoir à se reconnecter. La synchronisation y utilise d'autres collections Firestore (voir sync.js) ;
 *  - numéro de version : celui de la version en ligne + 1, suivi de « .dev » (calculé, jamais saisi : voir Core.devVersion) ;
 *  - repères : liseré violet sous la barre du haut, titre « AppliMémo DEV ». */
'use strict';
const Dev = (() => {
  const on = /\/dev\/(?:index\.html)?$/.test(location.pathname);
  const P = 'dev.';
  /* ce que « Copier les données de la version en ligne » reprend : les notes (et leurs classeurs…) et le contenu des Améliorations.
   * Pas les réglages de l'appareil, ni la synchronisation (à activer ici), ni la sécurité, ni les sons (autre base). */
  const COPY = ['applimemo2.data', 'applimemo2.amelio.notes', 'applimemo2.amelio.html', 'applimemo2.amelio.on'];
  const S = Storage.prototype, rawGet = S.getItem, rawSet = S.setItem, rawDel = S.removeItem;
  const mine = k => !/^firebase/i.test(String(k));   // ce qui est propre à la version Développement
  let frozen = false;   // pendant la copie des données : l'appli ne doit pas réécrire les siennes par-dessus
  if (on) {
    S.getItem = function (k) { return rawGet.call(this, mine(k) ? P + k : k); };
    S.setItem = function (k, v) { if (frozen && COPY.includes(k)) return; return rawSet.call(this, mine(k) ? P + k : k, v); };
    S.removeItem = function (k) { return rawDel.call(this, mine(k) ? P + k : k); };
    S.clear = function () { Object.keys(this).filter(k => k.startsWith(P)).forEach(k => rawDel.call(this, k)); };   // jamais les données de la version en ligne
    const F = IDBFactory.prototype, rawOpen = F.open, rawDelDb = F.deleteDatabase;
    F.open = function (name, ...a) { return rawOpen.call(this, mine(name) ? P + name : name, ...a); };
    F.deleteDatabase = function (name, ...a) { return rawDelDb.call(this, mine(name) ? P + name : name, ...a); };
    document.documentElement.classList.add('is-dev');
    document.title = 'AppliMémo DEV';
  }
  const online = k => { try { return rawGet.call(localStorage, k); } catch (e) { return null; } };
  return {
    on,
    suffix: on ? 'dev' : '',   // ajouté aux noms de collections Firestore
    cachePrefix: on ? 'amdev121' : 'am121',   // caches du service worker (sw.js)
    version: v => (on ? Core.devVersion(v) : v),
    otherUrl: () => new URL(on ? '../' : 'dev/', location.href).href,   // l'autre version du site
    hasOnline: () => on && COPY.some(k => online(k) !== null),
    /* remplace les données de cette version par celles de la version en ligne, stockées sur cet appareil (voir COPY) */
    copyFromOnline() {
      if (!on || !this.hasOnline()) return false;
      frozen = true;
      for (const k of COPY) { const raw = online(k); if (raw === null) rawDel.call(localStorage, P + k); else rawSet.call(localStorage, P + k, raw); }   // absent en ligne : retiré ici aussi
      return true;
    },
  };
})();
