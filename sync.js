/* Synchronisation entre appareils via Firebase (Authentication e-mail + mot de passe, Cloud Firestore).
 *
 * L'appli reste « locale d'abord » : les données vivent dans localStorage ; Firestore sert de point de rencontre.
 * Rien n'est chargé ni envoyé tant qu'on ne s'est pas connecté (Préférences). La logique de fusion est dans sync-core.js.
 *
 *  - Documents : users/{uid}/data/{clé} = { j : élément en JSON, at }.
 *  - Envoi : une transaction par élément (relecture du serveur, fusion, écriture) : une version plus récente n'est jamais écrasée.
 *  - Pas de cache Firestore sur disque : après une coupure, l'état local est simplement re-comparé au serveur.
 *  - Réception : appliquée seulement quand rien n'est en cours (saisie, fenêtre ouverte, « Annuler » affiché…), puis la page est redessinée.
 *  - Effacement automatique : seulement après une synchronisation réussie (voir main.js). */
'use strict';
const Sync = (() => {
  const META_KEY = 'applimemo.sync', SDK = '10.12.2';
  /* meta : { on : synchro voulue sur cet appareil, uid, email, done : premier échange réussi, vault, extras : dernières valeurs échangées } */
  let meta = {};
  try { meta = JSON.parse(localStorage.getItem(META_KEY)) || {}; } catch (e) { /* ignoré */ }
  const saveMeta = () => { try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) { /* ignoré */ } };
  const enabled = () => !!meta.on;

  let backend = null, connecting = null, user = null, unlisten = null;
  let remote = null;   // Map clé → JSON ; null tant que le serveur n'a pas répondu
  let timer = 0, running = false, again = false, lastEdit = 0, lastSync = 0, needPurge = true;
  let status = 'off', detail = '';

  /* ---------- Firebase (chargé à la demande depuis gstatic ; mis en cache par sw.js) ---------- */
  async function firebaseBackend() {
    const base = `https://www.gstatic.com/firebasejs/${SDK}`;
    const [{ initializeApp }, A, F] = await Promise.all([import(`${base}/firebase-app.js`), import(`${base}/firebase-auth.js`), import(`${base}/firebase-firestore.js`)]);
    const app = initializeApp(FIREBASE_CONFIG, 'applimemo');
    const auth = A.getAuth(app), db = F.getFirestore(app);
    const col = () => F.collection(db, 'users', auth.currentUser.uid, 'data');
    return {
      onAuth: cb => A.onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, email: u.email } : null)),
      signIn: (email, pw) => A.signInWithEmailAndPassword(auth, email, pw),
      resetPassword: email => A.sendPasswordResetEmail(auth, email),
      signOut: () => A.signOut(auth),
      listen: (cb, err) => F.onSnapshot(col(), { includeMetadataChanges: true }, s => {
        if (!s.metadata.fromCache) cb(new Map(s.docs.map(d => [d.id, d.data().j])));   // uniquement des réponses du serveur
      }, err),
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
    stopListen();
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
    return !!(typing || !$('#sheet').hidden || !$('#pop').hidden || $('#toast:not([hidden]) button') || rec || dupMode
      || $('.dragging, .lifting') || Date.now() - lastEdit < 1500);
  }
  const remoteEntities = () => {
    const m = new Map();
    for (const [k, j] of remote) { const e = SyncCore.decode(k, j); if (e) m.set(k, e); }
    return m;
  };
  const vaultPlan = entities => SyncCore.vaultStep(meta.vault, state.vault, SyncCore.decodeVault(remote.get('vault')), SyncCore.ownSecrets(state, entities));

  async function send(key, fn) { const json = await backend.update(key, fn); if (remote) remote.set(key, json); return json; }

  function readExtras() {
    const notes = amNotes(), html = amHtmls();
    return SyncCore.cleanExtras({
      planDates: planDates(), planName: planName() === 'Planning' ? '' : planName(),
      notes: Object.fromEntries(Object.entries(notes).map(([k, t]) => [k, { t, h: html[k] || '' }])),
      levelDays: prefs.levelDays || {}, themes: Array.isArray(prefs.themes) ? prefs.themes : null,
    });
  }
  function writeExtras(x) {
    setPlanDates(x.planDates);
    try { if (x.planName) localStorage.setItem(PLAN_NAME_KEY, x.planName); else localStorage.removeItem(PLAN_NAME_KEY); } catch (e) { /* ignoré */ }
    const t = {}, h = {};
    for (const [k, v] of Object.entries(x.notes)) { t[k] = v.t; if (v.h) h[k] = v.h; }
    amStore.set(AM_NOTES_KEY, JSON.stringify(t)); amStore.set(AM_HTML_KEY, JSON.stringify(h));
    prefs.levelDays = { ...x.levelDays };
    if (x.themes) prefs.themes = [...x.themes]; else delete prefs.themes;
    savePrefs();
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
      let entities = remoteEntities();
      // 1. coffre : toujours en premier, pour ne jamais mélanger des notes chiffrées avec deux mots de passe
      const step = vaultPlan(entities);
      if (step === 'conflict') { setStatus('conflict'); return; }
      if (step === 'push') {
        const json = await send('vault', old => (SyncCore.vaultStep(meta.vault, state.vault, SyncCore.decodeVault(old), SyncCore.ownSecrets(state, entities)) === 'push' ? JSON.stringify(state.vault) : null));
        if (SyncCore.vsig(SyncCore.decodeVault(json)) === SyncCore.vsig(state.vault)) { meta.vault = SyncCore.vsig(state.vault); saveMeta(); }
        else again = true;   // le serveur a changé entre-temps : on réexamine
      }
      if (!remote) return;
      // 2. envoi
      const first = !meta.done;
      const keys = [...SyncCore.reconcile(state, remoteEntities(), first).push.keys()];
      let error = null;
      if (keys.length) setStatus('sending', `${keys.length} élément${keys.length > 1 ? 's' : ''}`);
      for (let i = 0; i < keys.length && remote; i += 10) {
        const results = await Promise.allSettled(keys.slice(i, i + 10).map(key => send(key, old => {
          const r = old === undefined ? null : SyncCore.decode(key, old), m = SyncCore.mergeEntity(key, SyncCore.split(state).get(key), r, first);
          return !m || (r && SyncCore.sig(key, m) === SyncCore.sig(key, r)) ? null : JSON.stringify(m);
        })));
        const bad = results.find(x => x.status === 'rejected');
        if (bad) { error = bad.reason; if (offlineCode(error)) break; }
      }
      if (!remote) return;
      // 3. réception
      entities = remoteEntities();
      const pull = SyncCore.reconcile(state, entities, first).pull, vstep = vaultPlan(entities);
      if (vstep === 'conflict') { setStatus('conflict'); return; }
      if (pull.size || vstep === 'pull') {
        if (busy()) waiting = true;
        else {
          if (vstep === 'pull') {
            const v = SyncCore.decodeVault(remote.get('vault'));
            if (!v || !state.vault || v.salt !== state.vault.salt) lockVault(true);
            state.vault = v;
          }
          for (const date of SyncCore.apply(state, pull)) delete dayHist[date];   // « annuler » d'une journée reçue : périmé
          changed = true;
        }
      }
      if (vstep === 'same' || (vstep === 'pull' && !waiting)) { meta.vault = SyncCore.vsig(state.vault); saveMeta(); }
      // 4. Planning, Améliorations, thématiques
      if (changed || !busy()) { if (await syncExtras()) changed = true; }
      else if (extrasPending()) waiting = true;
      if (changed) { flush(); redraw(); }
      if (error) fail(error);
      else if (waiting) setStatus('pending');
      else {
        meta.done = true; saveMeta(); lastSync = Date.now(); setStatus('ok');
        if (needPurge) {
          needPurge = false;
          const n = purgeExpired();
          if (n) { redraw(); toast(`${n} élément${n > 1 ? 's' : ''} arrivé${n > 1 ? 's' : ''} au bout de sa durée d’archivage ${n > 1 ? 'ont été effacés' : 'a été effacé'}.`); }
        }
      }
    } catch (e) { fail(e); }
    finally {
      running = false;
      if (again) { again = false; schedule(500); } else if (waiting) schedule(1500);
    }
  }

  /* ---------- Réunir deux coffres (créés séparément sur deux appareils) ---------- */
  function mergeVaultsSheet() {
    openSheet(`<h3>🔐 Réunir les deux coffres</h3><p class="meta">Cet appareil a son propre coffre, différent de celui déjà synchronisé. Ses mots de passe vont être rechiffrés avec le coffre synchronisé.</p>
      <form class="form"><label>Mot de passe du coffre de <b>cet appareil</b><input type="password" name="a" autocomplete="off"></label>
      <label>Mot de passe du coffre <b>déjà synchronisé</b><input type="password" name="b" autocomplete="off"></label>
      <div class="row" style="margin-top:8px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Réunir</button></div></form>`, c => {
      $('[data-no]', c).onclick = closeSheet;
      $('form', c).onsubmit = async e => {
        e.preventDefault();
        const f = e.target, target = remote && SyncCore.decodeVault(remote.get('vault'));
        if (!target) return toast('Attends la connexion au serveur.');
        const mine = await Vault.unlock(f.a.value, state.vault);
        if (!mine) return toast('Mot de passe de cet appareil incorrect.');
        const theirs = await Vault.unlock(f.b.value, target);
        if (!theirs) return toast('Mot de passe du coffre synchronisé incorrect.');
        const notes = liveNotes().filter(n => n.type === 'password' && n.data.enc && (!n.data.kid || n.data.kid === state.vault.salt));
        try {
          const encs = [];
          for (const n of notes) encs.push(await Vault.encrypt(theirs, await Vault.decrypt(mine, n.data.enc)));
          notes.forEach((n, i) => { n.data.enc = encs[i]; n.data.kid = target.salt; touch(n); });
        } catch (err) { return toast('Une note n’est pas déchiffrable : rien n’a été modifié.'); }
        lockVault(true); state.vault = { ...target }; meta.vault = SyncCore.vsig(target); saveMeta();
        save(); closeSheet(); toast('Coffres réunis ✓'); render(); schedule(0);
      };
    });
  }

  /* ---------- Carte des Préférences ---------- */
  const LABELS = {
    off: 'Non connecté.', signin: 'Connexion nécessaire.', wait: '… En attente du serveur.', sending: '↑ Envoi en cours', pending: '↻ Mise à jour en attente : elle se fera dès que tu auras fini ta saisie.',
    ok: '🟢 Synchronisé', offline: '⚪ Hors ligne : tes modifications partiront au retour du réseau.', conflict: '⚠️ Synchronisation en pause : deux coffres de mots de passe différents.', error: '⚠️',
  };
  function statusText() {
    const t = status === 'ok' && lastSync ? ` à ${new Date(lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : '';
    return LABELS[status] + t + (detail ? ` ${status === 'sending' ? '(' + detail + ')' : detail}` : '');
  }
  const mode = () => (user ? 'user' : meta.on && status !== 'signin' ? 'resume' : 'form');
  function boxHTML() {
    const line = `<p class="meta" id="sync-status" role="status">${esc(statusText())}</p>`;
    if (mode() === 'user') return `<p class="meta">Connecté : <b>${esc(user.email)}</b></p>${line}<div class="btn-list">
      <button id="sy-fix" class="btn-gold" ${status === 'conflict' ? '' : 'hidden'}>🔐 Réunir les coffres…</button><button id="sy-now">Synchroniser maintenant</button><button id="sy-out">Se déconnecter</button></div>`;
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
    const fix = $('#sy-fix', box); if (fix) fix.onclick = mergeVaultsSheet;
  }
  function setStatus(s, d = '') {
    const changed = s !== status;
    status = s; detail = d;
    const box = $('#sync-box');
    if (box) {   // on ne reconstruit la carte que si elle change de forme (sinon une saisie en cours serait effacée)
      if (box.dataset.mode !== mode()) { box.dataset.mode = mode(); box.innerHTML = boxHTML(); bind(); }
      else { $('#sync-status', box).textContent = statusText(); const fix = $('#sy-fix', box); if (fix) fix.hidden = s !== 'conflict'; }
    }
    if (changed && s === 'conflict') toast('Synchronisation en pause : ouvre les Préférences pour réunir les coffres.');
    if (changed && s === 'error') toast('Synchronisation : ' + d);
  }

  /* ---------- Déclencheurs ---------- */
  saveHooks.push(() => { lastEdit = Date.now(); if (user) schedule(2000); });
  document.addEventListener('visibilitychange', () => {
    if (!meta.on) return;
    if (document.hidden) cycle(); else { needPurge = true; start(); }
  });
  window.addEventListener('online', start);
  // Planning, Améliorations et thématiques ne passent pas par save() : on les surveille
  setInterval(() => { if (user && remote && !running && meta.done && !SyncCore.same(readExtras(), meta.extras)) cycle(); }, 4000);
  setInterval(() => { if (meta.on && (status === 'offline' || status === 'error')) start(); }, 30000);

  return { enabled, start, signIn, signOut, card, bind, cycle, status: () => status };
})();
