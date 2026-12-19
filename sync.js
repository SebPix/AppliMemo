/* Synchronisation entre appareils via Firebase (Authentication e-mail + mot de passe, Cloud Firestore).
 *
 * L'appli reste « locale d'abord » : les données vivent dans localStorage ; Firestore sert de point de rencontre.
 * Rien n'est chargé ni envoyé tant qu'on ne s'est pas connecté (Préférences). La logique de fusion est dans sync-core.js.
 *
 *  - Documents : users/{uid}/data121/{clé} = { j : élément en JSON, at }. La 1.1.7 utilise « data » : les deux applis ne se mélangent pas.
 *  - Version Développement : mêmes noms suivis de « dev » (data121dev, audio121dev), les règles Firestore les couvrent déjà.
 *  - Sons : users/{uid}/audio121/ : « <id> » = { v, n, mime, kid, iv } et ses morceaux « <id>.<v>.<i> » = { d : base64 } (un document
 *    Firestore est limité à 1 Mo). Lus à la demande seulement ; envoyés avant les notes qui les citent ; chiffrés s'ils sont protégés.
 *  - Envoi : une transaction par élément (relecture du serveur, fusion, écriture) : une version plus récente n'est jamais écrasée.
 *  - Pas de cache Firestore sur disque : après une coupure, l'état local est simplement re-comparé au serveur.
 *  - Réception : appliquée seulement quand rien n'est en cours (saisie, fenêtre ouverte, « Annuler » affiché…), puis la page est redessinée.
 *  - Effacement automatique : seulement après une synchronisation réussie (voir main.js). */
'use strict';
const Sync = (() => {
  const META_KEY = 'applimemo2.sync', SDK = '10.12.2', COLLECTION = 'data121' + Dev.suffix, SOUNDS = 'audio121' + Dev.suffix;   // « …dev » : la version Développement a ses propres données (dev.js)
  const CHUNK = 700000, MAX_SOUND = 30e6, MAX_DOC = 1000000;
  /* meta : { on : synchro voulue sur cet appareil, uid, email, done : premier échange réussi, extras, reglages : dernières valeurs échangées,
   *          sons : { id : empreinte sous laquelle le serveur l'a } } */
  let meta = {};
  try { meta = JSON.parse(localStorage.getItem(META_KEY)) || {}; } catch (e) { /* ignoré */ }
  const saveMeta = () => { try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) { /* ignoré */ } };
  const enabled = () => !!meta.on;

  let backend = null, connecting = null, user = null, unlisten = null;
  let remote = null;   // Map clé → JSON ; null tant que le serveur n'a pas répondu
  let timer = 0, running = false, again = false, lastEdit = 0, lastSync = 0, needPurge = true;
  let status = 'off', detail = '', soundNote = '';
  const absent = new Map();   // son pas (encore) sur le serveur : id → { at : prochain essai, wait }

  /* ---------- Firebase (chargé à la demande depuis gstatic ; mis en cache par sw.js) ---------- */
  async function firebaseBackend() {
    const base = `https://www.gstatic.com/firebasejs/${SDK}`;
    const [{ initializeApp }, A, F] = await Promise.all([import(`${base}/firebase-app.js`), import(`${base}/firebase-auth.js`), import(`${base}/firebase-firestore.js`)]);
    const app = initializeApp(FIREBASE_CONFIG, 'applimemo2');
    const auth = A.getAuth(app), db = F.getFirestore(app);
    const col = () => F.collection(db, 'users', auth.currentUser.uid, COLLECTION);
    const file = name => F.doc(db, 'users', auth.currentUser.uid, SOUNDS, name);
    // connexion à part, sans mémoire, pour prouver une adresse par lien : la session de synchronisation n'est pas touchée
    let side = null;
    const checker = () => side || (side = A.initializeAuth(initializeApp(FIREBASE_CONFIG, 'applimemo2-verif'), { persistence: A.inMemoryPersistence }));
    return {
      onAuth: cb => A.onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, email: u.email } : null)),
      signIn: (email, pw) => A.signInWithEmailAndPassword(auth, email, pw),
      resetPassword: email => A.sendPasswordResetEmail(auth, email),
      signOut: () => A.signOut(auth),
      sendLink: (email, url) => A.sendSignInLinkToEmail(checker(), email, { url, handleCodeInApp: true }),
      checkLink: async (email, link) => {
        if (!A.isSignInWithEmailLink(checker(), link)) throw Object.assign(new Error('lien'), { code: 'auth/invalid-action-code' });
        await A.signInWithEmailLink(checker(), email, link); await A.signOut(checker());
      },
      listen: (cb, err) => F.onSnapshot(col(), { includeMetadataChanges: true }, s => {
        if (!s.metadata.fromCache) cb(new Map(s.docs.map(d => [d.id, d.data().j])));   // uniquement des réponses du serveur
      }, err),
      getFile: async name => { const s = await F.getDocFromServer(file(name)); return s.exists() ? s.data() : undefined; },
      setFile: (name, value) => F.runTransaction(db, async tx => { tx.set(file(name), value); }),   // transaction : échoue hors ligne au lieu d'attendre sans fin
      delFile: name => F.runTransaction(db, async tx => { tx.delete(file(name)); }),
      /** fn(ancien JSON | undefined) → nouveau JSON, ou null pour ne rien écrire. Renvoie le JSON désormais sur le serveur. */
      update: (key, fn) => {
        const ref = F.doc(col(), key);
        return F.runTransaction(db, async tx => {
          const s = await tx.get(ref), old = s.exists() ? s.data().j : undefined, next = fn(old);
          if (next === null) return old;
          tx.set(ref, { j: next, at: F.serverTimestamp() });
          return next;
        });
      },
    };
  }
  let factory = firebaseBackend;
  try { if (window.parent !== window && window.parent.__applimemoSync) factory = window.parent.__applimemoSync; } catch (e) { /* cadre d'une autre origine */ }   // tests/sync-ui.html : faux serveur

  function connect() {
    if (backend) return Promise.resolve(backend);
    return connecting || (connecting = factory().then(b => { backend = b; b.onAuth(onUser); return b; }).finally(() => { connecting = null; }));
  }
  function stopListen() { if (unlisten) unlisten(); unlisten = null; remote = null; }
  function listen() {
    stopListen(); absent.clear();
    setStatus('wait');
    unlisten = backend.listen(docs => { remote = docs; schedule(0); }, err => { unlisten = null; fail(err); });
  }
  function onUser(u) {
    stopListen(); user = u;
    if (!u) return setStatus(meta.on ? 'signin' : 'off');
    if (meta.uid && meta.uid !== u.uid) meta = {};   // autre compte : on repart comme un premier échange
    Object.assign(meta, { on: true, uid: u.uid, email: u.email }); saveMeta();
    needPurge = true;
    listen();
  }
  async function signIn(email, pw) {
    const was = meta.on;
    try { const b = await connect(); await b.signIn(email, pw); meta.on = true; saveMeta(); }
    catch (e) { meta.on = was; saveMeta(); throw e; }
  }
  async function signOut() {
    meta.on = false; saveMeta(); clearTimeout(timer); stopListen();
    if (backend) await backend.signOut();
    user = null; setStatus('off');
  }
  /** Au démarrage et au retour du réseau. */
  function start() {
    if (!meta.on || !FIREBASE_CONFIG) return;
    if (!backend) return connect().catch(() => setStatus('offline'));
    if (user && !unlisten) listen(); else schedule(0);
  }

  const offlineCode = e => !navigator.onLine || /unavailable|network|deadline|fetch|import/i.test(`${e && e.code} ${e && e.message}`);
  function message(e) {
    const c = `${e && e.code}`;
    if (/invalid-credential|wrong-password|user-not-found|invalid-email|invalid-login/.test(c)) return 'E-mail ou mot de passe incorrect.';
    if (/too-many-requests/.test(c)) return 'Trop d’essais : réessaie dans quelques minutes.';
    if (/permission-denied/.test(c)) return 'Accès refusé par Firestore : vérifie les règles et l’UID.';
    if (/resource-exhausted/.test(c)) return 'Quota gratuit Firebase atteint : reprise demain.';
    if (offlineCode(e)) return 'Pas de réseau.';
    return (e && e.message) || 'Erreur inconnue.';
  }
  function fail(e) { if (offlineCode(e)) setStatus('offline'); else setStatus('error', message(e)); }

  /* ---------- Un cycle de synchronisation ---------- */
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(cycle, ms); }

  /** Vrai : redessiner maintenant ferait perdre une saisie, une fenêtre, un geste ou rendrait « Annuler » faux. */
  function busy() {
    const a = document.activeElement;
    const typing = !document.hidden && a && (a.isContentEditable || /^(TEXTAREA|SELECT)$/.test(a.tagName)
      || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|file|color)$/.test(a.type)));
    return !!(typing || !$('#sheet').hidden || !$('#pop').hidden || $('#toast:not([hidden]) button') || rec
      || $('.dragging, .lifting') || Date.now() - lastEdit < 1500);
  }
  const remoteEntities = () => {
    const m = new Map();
    for (const [k, j] of remote) { const e = SyncCore.decode(k, j); if (e) m.set(k, e); }
    const old = remote.has('vault') && SyncCore.decodeLegacyVault(remote.get('vault'));   // coffre unique d'une version précédente
    if (old && !m.has(old[0])) m.set(...old);
    return m;
  };

  async function send(key, fn) { const json = await backend.update(key, fn); if (remote) remote.set(key, json); return json; }

  function readExtras() {
    const notes = amNotes(), html = amHtmls();
    return SyncCore.cleanExtras({ notes: Object.fromEntries(Object.entries(notes).map(([k, t]) => [k, { t, h: html[k] || '' }])) });
  }
  function writeExtras(x) {
    const t = {}, h = {};
    for (const [k, v] of Object.entries(x.notes)) { t[k] = v.t; if (v.h) h[k] = v.h; }
    amStore.set(AM_NOTES_KEY, JSON.stringify(t)); amStore.set(AM_HTML_KEY, JSON.stringify(h));
    amShownKey = null; ameliApply();
  }
  /** Renvoie true si quelque chose a changé sur cet appareil. */
  async function syncExtras() {
    const local = readExtras(), server = SyncCore.decodeExtras(remote.get('extras'));
    let merged = server ? SyncCore.mergeExtras(meta.extras, local, server) : local;
    if (!server || !SyncCore.same(merged, server)) {
      await send('extras', old => {
        const r = SyncCore.decodeExtras(old);
        merged = r ? SyncCore.mergeExtras(meta.extras, local, r) : local;
        return r && SyncCore.same(merged, r) ? null : JSON.stringify(merged);
      });
    }
    if (!SyncCore.same(readExtras(), local)) { again = true; return false; }   // modifié pendant l'envoi : on recommencera
    const changed = !SyncCore.same(merged, local);
    if (changed) writeExtras(merged);
    meta.extras = merged; saveMeta();
    return changed;
  }

  const extrasPending = () => !SyncCore.same(readExtras(), meta.extras) || !SyncCore.same(SyncCore.decodeExtras(remote.get('extras')), meta.extras);

  /* ---------- Réglages Google Agenda ---------- */
  const readSettings = () => SyncCore.cleanSettings(prefs);
  async function syncSettings() {
    const local = readSettings(), server = SyncCore.decodeSettings(remote.get('reglages'));
    let merged = server ? SyncCore.mergeSettings(meta.reglages, local, server) : local;
    if (!server || !SyncCore.same(merged, server)) {
      await send('reglages', old => {
        const r = SyncCore.decodeSettings(old);
        merged = r ? SyncCore.mergeSettings(meta.reglages, local, r) : local;
        return r && SyncCore.same(merged, r) ? null : JSON.stringify(merged);
      });
    }
    if (!SyncCore.same(readSettings(), local)) { again = true; return false; }
    const changed = !SyncCore.same(merged, local);
    if (changed) { Object.assign(prefs, merged); savePrefs(); }
    meta.reglages = merged; saveMeta();
    return changed;
  }
  const settingsPending = () => !SyncCore.same(readSettings(), meta.reglages) || !SyncCore.same(SyncCore.decodeSettings(remote.get('reglages')), meta.reglages);

  /* ---------- Sons ---------- */
  /** Notes telles qu'elles seront après cet échange (ici et serveur réunis) : c'est elles qui disent quels sons envoyer, et sous quelle forme. */
  function mergedNotes() {
    const all = SyncCore.split(state);
    for (const [k, r] of remoteEntities()) all.set(k, SyncCore.mergeEntity(k, all.get(k), r));
    return [...all].filter(([k, x]) => k[0] === 'n' && !x.deletedAt).map(([, x]) => x);
  }
  const validHead = h => !!h && typeof h.v === 'string' && Number.isInteger(h.n) && h.n > 0 && h.n <= 80;
  async function uploadSounds() {
    let locked = 0, tooBig = 0;
    meta.sons = meta.sons || {};
    for (const [id, kid] of soundIndex([...mergedNotes(), ...templateSounds()])) {
      if (meta.sons[id] === kid) continue;
      const rec = await AudioStore.raw(id);
      if (!rec || (isSealed(rec) && rec.kid !== kid && !keys.has(rec.kid))) continue;   // pas ici : rien à envoyer
      const old = await backend.getFile(id);
      if (validHead(old) && (old.kid || '') === kid) { meta.sons[id] = kid; saveMeta(); continue; }
      const p = await packSound(id, kid);
      if (!p) continue;
      if (p.locked) { locked++; continue; }
      if (p.data.byteLength > MAX_SOUND) { tooBig++; continue; }
      setStatus('sending', 'sons');
      const text = toB64(p.data), v = uid(), n = Math.max(1, Math.ceil(text.length / CHUNK));
      for (let i = 0; i < n; i++) await backend.setFile(`${id}.${v}.${i}`, { d: text.slice(i * CHUNK, (i + 1) * CHUNK) });
      await backend.setFile(id, { v, n, mime: p.mime, kid: p.kid, iv: p.iv });
      if (validHead(old)) for (let i = 0; i < old.n; i++) await backend.delFile(`${id}.${old.v}.${i}`);   // (ex. ancienne version en clair d'un son désormais protégé)
      meta.sons[id] = kid; saveMeta();
    }
    return [locked && `${locked} son(s) protégé(s) partiront quand leur document sera ouvert.`, tooBig && `${tooBig} son(s) trop volumineux (plus de 30 Mo) non envoyé(s).`].filter(Boolean).join(' ');
  }
  async function downloadSounds() {
    let got = 0;
    meta.sons = meta.sons || {};
    for (const [id, kid] of soundIndex()) {
      const rec = await AudioStore.raw(id);
      if (rec && !(isSealed(rec) && rec.kid !== kid)) continue;
      const a = absent.get(id);
      if (a && a.at > Date.now()) continue;
      const later = () => absent.set(id, { wait: a ? Math.min(a.wait * 2, 36e5) : 30000, at: Date.now() + (a ? Math.min(a.wait * 2, 36e5) : 30000) });   // essais de plus en plus espacés
      const h = await backend.getFile(id);
      if (!validHead(h) || (rec && h.kid === rec.kid)) { later(); continue; }
      let text = '';
      for (let i = 0; i < h.n; i++) { const c = await backend.getFile(`${id}.${h.v}.${i}`); if (!c || typeof c.d !== 'string') { text = null; break; } text += c.d; }
      if (text === null) { later(); continue; }
      await unpackSound(id, { mime: h.mime, kid: h.kid || '', iv: h.iv || '', data: fromB64(text) });
      meta.sons[id] = h.kid || ''; saveMeta(); absent.delete(id); got++;
    }
    return got;
  }

  /** Redessine la page sans la faire remonter. */
  function redraw() {
    const y = document.body.scrollTop, w = window.scrollY;
    render();
    document.body.scrollTop = y; if (w) window.scrollTo(0, w);
  }

  async function cycle() {
    clearTimeout(timer);
    if (!user || !remote) return;
    if (running) { again = true; return; }
    running = true;
    let waiting = false, changed = false;
    try {
      let error = null;
      // 0. sons à envoyer, avant les notes qui les citent ; un échec ne retient pas les notes
      try { soundNote = await uploadSounds(); } catch (e) { error = e; }
      if (!remote) return;
      // 1. envoi (les coffres-forts d'abord : un document protégé ne doit pas arriver ailleurs avant le sien)
      const keys_ = [...SyncCore.reconcile(state, remoteEntities()).push.keys()].sort((a, b) => (b[0] === 'k') - (a[0] === 'k'));
      if (keys_.length) setStatus('sending', `${keys_.length} élément${keys_.length > 1 ? 's' : ''}`);
      for (let i = 0; i < keys_.length && remote; i += 10) {
        const results = await Promise.allSettled(keys_.slice(i, i + 10).map(key => send(key, old => {
          const r = old === undefined ? null : SyncCore.decode(key, old), m = SyncCore.mergeEntity(key, SyncCore.split(state).get(key), r);
          if (!m || (r && SyncCore.sig(key, m) === SyncCore.sig(key, r))) return null;
          const json = JSON.stringify(m);
          if (new Blob([json]).size > MAX_DOC) throw new Error(`« ${m.title || m.name || 'Un document'} » est trop volumineux (plus de 1 Mo) pour être synchronisé.`);
          return json;
        })));
        const bad = results.find(x => x.status === 'rejected');
        if (bad) { error = bad.reason; if (offlineCode(error)) break; }
      }
      if (!remote) return;
      // 2. réception
      const pull = SyncCore.reconcile(state, remoteEntities()).pull;
      if (pull.size) {
        if (busy()) waiting = true;
        else { SyncCore.apply(state, pull); changed = true; }
      }
      // 3. notes Améliorations et réglages
      if (changed || !busy()) {
        if (await syncExtras()) changed = true;
        if (await syncSettings()) changed = true;
      } else if (extrasPending() || settingsPending()) waiting = true;
      // 4. sons à recevoir
      try { if (await downloadSounds() && !busy()) changed = true; } catch (e) { error = error || e; }
      if (changed) { flush(); redraw(); }
      if (error) fail(error);
      else if (waiting) setStatus('pending');
      else {
        meta.done = true; saveMeta(); lastSync = Date.now(); setStatus('ok');
        if (needPurge) {
          needPurge = false;
          dueCheck();   // éphémères arrivées à échéance : une fenêtre les propose (rien n'est supprimé d'office)
        }
      }
    } catch (e) { fail(e); }
    finally {
      running = false;
      if (again) { again = false; schedule(500); } else if (waiting) schedule(1500);
    }
  }

  /* ---------- Carte des Préférences ---------- */
  const LABELS = {
    off: 'Non connecté.', signin: 'Connexion nécessaire.', wait: '… En attente du serveur.', sending: '↑ Envoi en cours', pending: '↻ Mise à jour en attente : elle se fera dès que tu auras fini ta saisie.',
    ok: '🟢 Synchronisé', offline: '⚪ Hors ligne : tes modifications partiront au retour du réseau.', error: '⚠️',
  };
  function statusText() {
    const t = status === 'ok' && lastSync ? ` à ${new Date(lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : '';
    return LABELS[status] + t + (detail ? ` ${status === 'sending' ? '(' + detail + ')' : detail}` : '') + (status === 'ok' && soundNote ? ' · ' + soundNote : '');
  }
  const mode = () => (user ? 'user' : meta.on && status !== 'signin' ? 'resume' : 'form');
  function boxHTML() {
    const line = `<p class="meta" id="sync-status" role="status">${esc(statusText())}</p>`;
    if (mode() === 'user') return `<p class="meta">Connecté : <b>${esc(user.email)}</b></p>${line}<div class="btn-list">
      <button id="sy-now">Synchroniser maintenant</button><button id="sy-out">Se déconnecter</button></div>`;
    if (mode() === 'resume') return `<p class="meta">Compte : <b>${esc(meta.email || '')}</b></p>${line}<div class="btn-list"><button id="sy-now">Réessayer</button><button id="sy-out">Se déconnecter</button></div>`;
    return `<p class="meta">Retrouve tes données sur tous tes appareils. Les données déjà présentes ici sont réunies avec celles du compte.</p>
      <form class="form" id="sy-form"><label>Adresse e-mail<input type="email" name="email" autocomplete="username" autocapitalize="off" value="${esc(meta.email || '')}" required></label>
      <label>Mot de passe<input type="password" name="pw" autocomplete="current-password" required></label>
      <div class="btn-list" style="margin-top:8px"><button class="btn-gold" type="submit">Se connecter</button><button type="button" id="sy-reset">Mot de passe oublié</button></div></form>${line}`;
  }
  const card = () => (FIREBASE_CONFIG ? `<div class="card"><h3>🔄 Synchronisation entre appareils</h3><div id="sync-box" data-mode="${mode()}">${boxHTML()}</div></div>` : '');
  function bind() {
    const box = $('#sync-box'); if (!box) return;
    const f = $('#sy-form', box);
    if (f) {
      f.onsubmit = async e => {
        e.preventDefault();
        const btn = $('[type=submit]', f); btn.disabled = true;
        try { await signIn(f.elements.email.value.trim(), f.elements.pw.value); document.activeElement.blur(); toast('Connecté ✓'); }
        catch (err) { toast(message(err)); }
        btn.disabled = false;
      };
      $('#sy-reset', box).onclick = async () => {
        const email = f.elements.email.value.trim(); if (!email) return toast('Saisis d’abord ton adresse e-mail.');
        try { await (await connect()).resetPassword(email); toast('E-mail de réinitialisation envoyé ✓'); } catch (err) { toast(message(err)); }
      };
    }
    const now_ = $('#sy-now', box); if (now_) now_.onclick = () => { needPurge = true; start(); };
    const out = $('#sy-out', box); if (out) out.onclick = () => confirmSheet('Se déconnecter ? Les données restent sur cet appareil, sans être synchronisées.', 'Se déconnecter', async () => { await signOut(); render(); });
  }
  function setStatus(s, d = '') {
    const changed = s !== status;
    status = s; detail = d;
    const box = $('#sync-box');
    if (box) {   // on ne reconstruit la carte que si elle change de forme (sinon une saisie en cours serait effacée)
      if (box.dataset.mode !== mode()) { box.dataset.mode = mode(); box.innerHTML = boxHTML(); bind(); }
      else $('#sync-status', box).textContent = statusText();
    }
    if (changed && s === 'error') toast('Synchronisation : ' + d);
  }

  /* ---------- Déclencheurs ---------- */
  saveHooks.push(() => { lastEdit = Date.now(); if (user) schedule(2000); });
  document.addEventListener('visibilitychange', () => {
    if (!meta.on) return;
    if (document.hidden) cycle(); else { needPurge = true; start(); }
  });
  window.addEventListener('online', start);
  // les notes Améliorations et les réglages ne passent pas par save() : on les surveille
  setInterval(() => { if (user && remote && !running && meta.done && (!SyncCore.same(readExtras(), meta.extras) || !SyncCore.same(readSettings(), meta.reglages))) cycle(); }, 4000);
  setInterval(() => { if (user && remote && !running && [...absent.values()].some(a => a.at <= Date.now())) cycle(); }, 30000);
  setInterval(() => { if (meta.on && (status === 'offline' || status === 'error')) start(); }, 30000);

  /* ---------- Preuve d'une adresse mail par lien (double vérification, voir mfa.js) ---------- */
  const mail = {
    available: () => !!FIREBASE_CONFIG,
    account: () => meta.email || '',
    send: async (email, url) => (await connect()).sendLink(email, url),
    check: async (email, link) => (await connect()).checkLink(email, link),
    message(e) {
      const c = `${e && e.code}`;
      if (/operation-not-allowed/.test(c)) return 'À activer d’abord dans Firebase : Authentication → Méthode de connexion → E-mail → « Lien envoyé par e-mail ».';
      if (/unauthorized-(continue-uri|domain)|invalid-continue-uri/.test(c)) return 'Ajoute l’adresse de ce site aux « Domaines autorisés » dans Firebase (Authentication → Paramètres).';
      if (/quota-exceeded|too-many-requests/.test(c)) return 'Limite de mails atteinte (5 par jour) : utilise Face ID / Touch ID ou le code de secours.';
      if (/invalid-action-code|expired-action-code|invalid-email|argument-error/.test(c)) return 'Lien incorrect, expiré ou déjà utilisé : demandes-en un nouveau.';
      return message(e);
    },
  };

  /** Quelque chose peut partir sans qu'aucune donnée ait changé (mot de passe saisi). */
  const poke = () => { if (user) schedule(500); };

  return { enabled, start, signIn, signOut, card, bind, cycle, poke, mail, status: () => status };
})();
