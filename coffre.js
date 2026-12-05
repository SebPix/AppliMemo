/* Documents protégés par mot de passe (« document » : un mémo, une liste, une écriture, des vocaux…). Deux façons :
 *   - dans un coffre-fort : le coffre a son mot de passe et son indice, qui ouvrent tous ses documents (state.vaults) ;
 *   - séparément : le document a son propre mot de passe et son propre indice (note.lock.own).
 * La page « Coffres-forts » réunit ces documents et, à part, « Mes mots de passe » (mdp.js).
 * Le contenu chiffré est dans note.lock ; lock.kid = empreinte (salt) du mot de passe qui l'ouvre. Le chiffrement est dans vault.js.
 * Par défaut un mot de passe n'est saisi qu'une fois sur l'appareil (la clé, non exportable, est gardée dans IndexedDB), sauf pour
 * les documents marqués « demander à chaque ouverture ». */
'use strict';

/* ---------- Clés des mots de passe saisis ---------- */
const keys = new Map();  // salt → clé
let lockTimer = null;
let askOk = '';          // document « demander à chaque ouverture » dont le mot de passe vient d'être saisi (oublié en le quittant)
let lockedView = null;   // document protégé affiché : { id, ct : version chiffrée correspondante, proxy : le document avec son contenu en clair, en mémoire seulement }
/** Clés mémorisées sur cet appareil (réglage « saisi une seule fois »). */
const KeyStore = (() => {
  let dbp;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('applimemo2-key', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('key');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const d = await db();
    return new Promise((res, rej) => { const t = d.transaction('key', mode), rq = fn(t.objectStore('key')); t.oncomplete = () => res(rq && rq.result); t.onerror = t.onabort = () => rej(t.error); });
  };
  const quiet = p => p.catch(() => {});
  return {
    put: (salt, key) => quiet(tx('readwrite', s => s.put({ salt, key }, salt))),
    del: salt => quiet(tx('readwrite', s => s.delete(salt))),
    clear: () => quiet(tx('readwrite', s => s.clear())),
    all: () => tx('readonly', s => s.getAll()).catch(() => []),
  };
})();
const showsSecrets = r => r.name === 'note' || r.name === 'mdp' || r.name === 'reglages' || (r.name === 'type' && r.type === 'password');
const redrawSecrets = () => { if (showsSecrets(parseRoute())) render(); };
/** Au démarrage : reprend les clés mémorisées. */
async function restoreKeys() {
  if (prefs.autoLock >= 0) return;
  let found = 0;
  for (const x of await KeyStore.all()) if (x && isKnownSalt(x.salt) && !asksEachTime(x.salt) && !keys.has(x.salt)) { keys.set(x.salt, x.key); await unsealSounds(x.salt, x.key); found++; }
  if (found) { redrawSecrets(); Sync.poke(); }
}
/** Après un changement de réglage : mémorise ou oublie les clés. */
function persistKeys() { KeyStore.clear().then(() => { if (prefs.autoLock < 0) keys.forEach((k, salt) => { if (!asksEachTime(salt)) KeyStore.put(salt, k); }); }); }
function armLock() { clearTimeout(lockTimer); if (keys.size && prefs.autoLock > 0) lockTimer = setTimeout(() => lockAll(), prefs.autoLock * 60000); }
function setKey(salt, key) {
  keys.set(salt, key); armLock(); if (prefs.autoLock < 0 && !asksEachTime(salt)) KeyStore.put(salt, key);
  return unsealSounds(salt, key).then(() => Sync.poke());   // sons reçus chiffrés : lisibles ; sons en attente de ce mot de passe : ils peuvent partir
}
function dropKey(salt) { keys.delete(salt); KeyStore.del(salt); }
function lockAll(silent) {
  KeyStore.clear(); askOk = ''; lockedView = null;
  if (!keys.size) return;
  keys.clear(); clearTimeout(lockTimer);
  if (!silent) toast('Tout est verrouillé 🔒');
  redrawSecrets();
}
function lockCoffre(c) {
  [c.salt, ...(c.old || []).map(p => p.salt)].forEach(dropKey);
  askOk = ''; lockedView = null; toast(`« ${c.name} » verrouillé 🔒`); redrawSecrets();
}
/** Oublie le mot de passe propre à un document. */
function lockDoc(n) { dropKey(n.lock.kid); askOk = ''; lockedView = null; toast('Document verrouillé 🔒'); redrawSecrets(); }
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, () => { if (keys.size) armLock(); }, true));
document.addEventListener('visibilitychange', () => { if (document.hidden && prefs.autoLock === 0) lockAll(true); });
window.addEventListener('hashchange', () => { const r = parseRoute(); if (r.name !== 'note' || r.id !== askOk) askOk = ''; if (!lockedView || r.id !== lockedView.id) lockedView = null; });

/* ---------- Coffres et documents ---------- */
/** { c : coffre, p : paramètres } pour une empreinte ; p ≠ c si le document date d'avant un changement de mot de passe. */
function findCoffre(salt) {
  const c = state.vaults.find(v => v.salt === salt && !v.deletedAt) || state.vaults.find(v => v.salt === salt);
  if (c) return { c, p: c };
  for (const v of state.vaults) { const p = (v.old || []).find(o => o.salt === salt); if (p) return { c: v, p }; }
  return null;
}
const coffres = () => live(state.vaults).filter(c => c.id !== PERSO).sort((a, b) => a.name.localeCompare(b.name, 'fr'));   // coffres pour les documents
const isSecured = n => !!n.lock;
/** Empreinte du mot de passe qui ouvre un document ('' : pas protégé). */
const kidOf = n => (n.lock ? n.lock.kid || (coffres()[0] ? coffres()[0].salt : '') : '');
const isKnownSalt = salt => !!findCoffre(salt) || liveNotes().some(n => n.lock && n.lock.own && n.lock.own.salt === salt);
/** Ce qui protège un document : { c : son coffre (null : mot de passe propre), p : paramètres, hint : indice } ; null si introuvable. */
function protectionOf(n) {
  if (!n.lock) return null;
  if (n.lock.own) return { c: null, p: n.lock.own, hint: n.lock.own.hint };
  const f = findCoffre(kidOf(n));
  return f && { c: f.c, p: f.p, hint: f.c.hint };
}
const coffreOf = n => { const f = protectionOf(n); return f ? f.c : null; };
const docsOf = c => liveNotes().filter(n => coffreOf(n) === c);
const keyFor = n => keys.get(kidOf(n));
/** Faut-il saisir un mot de passe pour ouvrir ce document ? */
const needsPassword = n => !keyFor(n) || (!!n.ask && askOk !== n.id);
/** Cadenas qui repère un document protégé, partout où son nom apparaît. */
const lockBadge = n => (n.lock ? '<span class="lockb" title="Protégé par mot de passe" role="img" aria-label="Protégé par mot de passe">🔒</span>' : '');

/* ---------- Formulaires ---------- */
const PW_MEMO = `<p class="memo">📝 <b>Mémo</b> — Un document peut avoir <b>son propre mot de passe</b> (et son indice), ou être rangé dans un <b>coffre-fort</b> : le mot de passe du coffre ouvre tous ses documents. Le nom d’un document reste visible. Mot de passe perdu = contenu perdu.</p>`;
/** Champ « indice » : sert à se souvenir du mot de passe ; stocké EN CLAIR (visible sans mot de passe), donc jamais le mot de passe lui-même. */
const hintField = v => `<label>Indice pour te rappeler du mot de passe<input type="text" name="h" maxlength="200" value="${esc(v)}" autocomplete="off" placeholder="ex. prénom du chat + année de naissance"></label>
  <p class="meta">⚠️ L’indice reste <b>lisible sans mot de passe</b> (et figure dans les exports .json) : n’y écris pas le mot de passe.</p>`;
const hintError = (hint, pw) => {
  const h = (hint || '').trim();
  if (!h) return 'Écris un indice pour te rappeler du mot de passe.';
  if (pw && h.toLowerCase().includes(pw.toLowerCase())) return 'L’indice ne doit pas contenir le mot de passe lui-même.';
  return '';
};
const passwordError = f => (f.a.value.length < 8 ? '8 caractères minimum.' : f.a.value !== f.b.value ? 'Les deux saisies diffèrent.' : hintError(f.h.value, f.a.value));
/** Champs d'un nouveau mot de passe (coffre ou document). */
const newPasswordFields = () => `<label>Mot de passe (8 caractères minimum)<input type="password" name="a" autocomplete="new-password"></label>
  <label>Confirmer<input type="password" name="b" autocomplete="new-password"></label>
  ${hintField('')}
  <label class="row" style="gap:8px"><input type="checkbox" name="ok" style="width:auto"><span>Je comprends que ce mot de passe ne peut <strong>pas être récupéré</strong>.</span></label>`;
const newCoffreFields = () => `<label>Nom du coffre-fort<input type="text" name="cname" maxlength="80" autocomplete="off" placeholder="ex. Banque, Famille…"></label>${newPasswordFields()}`;
const newPasswordError = f => passwordError(f) || (!f.ok.checked ? 'Coche la case pour confirmer.' : '');
/** Crée le coffre décrit par le formulaire → { c, key }, ou null (message affiché). */
async function createCoffre(f) {
  const name = f.cname.value.trim();
  const err = !name ? 'Donne un nom au coffre-fort.' : coffres().some(c => norm(c.name) === norm(name)) ? 'Un coffre-fort porte déjà ce nom.' : newPasswordError(f);
  if (err) { toast(err); return null; }
  const hint = f.h.value.trim(), { vault, key } = await Vault.create(f.a.value);
  const c = touch({ id: uid(), name, ...vault, hint });
  state.vaults.push(c); setKey(c.salt, key); save();
  return { c, key };
}
/** Nouveau mot de passe propre à un document → { own, key }. */
async function createOwn(password, hint) {
  const { vault, key } = await Vault.create(password);
  const own = { salt: vault.salt, iter: vault.iter, check: vault.check, hint: hint.trim() };
  setKey(own.salt, key);
  return { own, key };
}
const showHint = (el, hint) => { el.hidden = !el.hidden; el.textContent = '💡 ' + (hint || 'Aucun indice enregistré.'); };

/** Formulaire « mot de passe », avec l'indice ; onKey(clé) quand il est bon. */
function passwordForm(box, prot, onKey) {
  const { c, p } = prot;
  const perso = !!c && c.id === PERSO;
  box.innerHTML = `<form class="card" data-pwform><h3 style="margin-top:0">${perso ? '🔑 Mes mots de passe' : c ? `🔒 Coffre-fort « ${esc(c.name)} »` : '🔒 Document protégé'}</h3>
    ${c && p !== c ? '<p class="meta">Chiffré avant un changement de mot de passe : saisis l’<b>ancien</b> mot de passe.</p>' : ''}
    <input type="password" data-pw placeholder="${perso ? 'Mot de passe de « Mes mots de passe »' : c ? 'Mot de passe du coffre-fort' : 'Mot de passe de ce document'}" autocomplete="current-password">
    <button class="btn-gold" type="submit" style="width:100%;margin-top:10px">Déverrouiller</button>
    <button type="button" data-hint style="width:100%;margin-top:8px">💡 Indice</button><p data-hint-t class="meta" hidden style="margin-top:8px"></p></form>`;
  const form = $('[data-pwform]', box), input = $('[data-pw]', box);
  $('[data-hint]', box).onclick = () => showHint($('[data-hint-t]', box), prot.hint);
  setTimeout(() => input.focus(), 80);
  form.onsubmit = async e => {
    e.preventDefault();
    const k = await Vault.unlock(input.value, p);
    if (!k) { toast('Mot de passe incorrect.'); return input.select(); }
    await setKey(p.salt, k); onKey(k);
  };
}
/** Choix de la protection : mot de passe propre au document (option `own`), coffre-fort existant ou nouveau ;
 *  onOk({ kid, key, own, name }, champs) — own : paramètres du mot de passe propre (null pour un coffre). */
function protectionChooser(host, { current = null, own = true, okLabel, extra = '', onCancel }, onOk) {
  const list = coffres().filter(c => c !== current), sel = own ? 'own' : list[0] ? list[0].id : 'new';
  const count = c => { const k = docsOf(c).length; return `${k} document${k > 1 ? 's' : ''}`; };
  const opt = (v, label, meta = '') => `<label class="copt"><input type="radio" name="c" value="${v}" ${v === sel ? 'checked' : ''}><span class="grow">${label}</span><span class="meta">${meta}</span></label>`;
  host.innerHTML = `<form class="form">${PW_MEMO}
    <div class="coffre-pick">${own ? opt('own', '🔑 <b>Mot de passe propre à ce document</b>') : ''}${list.map(c => opt(c.id, `${keys.has(c.salt) ? '🔓' : '🔒'} Coffre-fort <b>${esc(c.name)}</b>`, count(c))).join('')}${opt('new', '＋ <b>Nouveau coffre-fort</b>')}</div>
    <div data-zone></div>${extra}
    <div class="row" style="margin-top:8px">${onCancel ? '<button type="button" class="grow" data-no>Annuler</button>' : ''}<button class="grow btn-gold" type="submit">${esc(okLabel)}</button></div></form>`;
  const form = $('form', host), zone = $('[data-zone]', host);
  const value = () => form.elements.c.value;
  const picked = () => list.find(c => c.id === value());
  const drawZone = () => {
    const c = picked();
    if (!c) { zone.innerHTML = value() === 'own' ? newPasswordFields() : newCoffreFields(); return; }
    if (keys.has(c.salt)) { zone.innerHTML = ''; return; }
    zone.innerHTML = `<label>Mot de passe de « ${esc(c.name)} »<div class="row"><input type="password" name="pw" class="grow" autocomplete="current-password"><button type="button" data-hint>💡 Indice</button></div></label><p class="meta" data-hint-t hidden></p>`;
    $('[data-hint]', zone).onclick = () => showHint($('[data-hint-t]', zone), c.hint);
  };
  $$('input[name=c]', form).forEach(r => (r.onchange = drawZone));
  drawZone();
  if (onCancel) $('[data-no]', host).onclick = onCancel;
  let busy = false;
  form.onsubmit = async e => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    try {
      const f = form.elements;
      let target;
      if (value() === 'own') {
        const err = newPasswordError(f); if (err) return toast(err);
        const made = await createOwn(f.a.value, f.h.value);
        target = { kid: made.own.salt, key: made.key, own: made.own, name: '' };
      } else {
        let c = picked(), key = c && keys.get(c.salt);
        if (!c) { const made = await createCoffre(f); if (!made) return; ({ c, key } = made); }
        else if (!key) {
          key = await Vault.unlock(f.pw.value, c);
          if (!key) return toast('Mot de passe incorrect.');
          await setKey(c.salt, key);
        }
        target = { kid: c.salt, key, own: null, name: c.name };
      }
      if (form.isConnected) await onOk(target, form.elements);
    } finally { busy = false; }
  };
}
/** Contenu protégé d'un document, pour la cible choisie. */
const lockFor = (target, enc, aud) => ({ enc, kid: target.kid, aud, ...(target.own ? { own: target.own } : {}) });
const placedMessage = target => (target.own ? 'Protégé par son propre mot de passe 🔐' : `Rangé dans « ${target.name} » 🔐`);

/* ---------- Page « Coffres-forts » : deux parties bien séparées ----------
 *   1. Mes mots de passe (personnels, voir mdp.js) ;
 *   2. les documents protégés de l'appli, un par ligne ou regroupés dans leur coffre-fort. */
function coffresPage(app) {
  setTitle('COFFRES-FORTS');
  const docs = liveNotes().filter(isSecured).sort((a, b) => (b.fav - a.fav) || noteTitle(a).localeCompare(noteTitle(b), 'fr'));
  const shown = [...coffres(), ...state.vaults.filter(c => c.id !== PERSO && c.deletedAt && docs.some(n => coffreOf(n) === c))];
  const rows = list => list.map(n => noteRow(n, [TYPE_META[n.type].one, keepShort(n)].filter(Boolean).join(' · '))).join('');
  const alone = docs.filter(n => !coffreOf(n)), p = persoCoffre(), open = !!p && keys.has(p.salt);
  app.innerHTML = `<section class="part part-perso"><h2>🔑 Mes mots de passe</h2>
      <a class="lrow perso-go" href="#/mdp"><span>${open ? '🔓' : '🔒'}</span><span class="grow"><strong>${p ? 'Ouvrir mes mots de passe' : 'Créer mon espace « Mes mots de passe »'}</strong><span class="meta">Mes comptes et sites personnels, classés à ma façon</span></span><span aria-hidden="true">›</span></a></section>
    <section class="part part-docs"><h2>📄 Documents de l’appli protégés</h2>
    <button class="btn-gold coffre-new" id="co-new">＋ Coffre-fort</button>
    ${PW_MEMO}
    ${p ? `<div class="lrow perso-line"><span aria-hidden="true">🔑</span><span class="grow">Mot de passe d’accès à « Mes mots de passe »<span class="meta" data-hint-t hidden></span></span>
      <button type="button" data-hint aria-label="Indice" title="Indice">💡</button><button type="button" data-more aria-label="Gérer ce mot de passe" title="Gérer">⋯</button></div>` : ''}
    ${alone.length ? `<div class="h2">Documents protégés individuellement</div><div class="alone">${rows(alone)}</div>` : ''}
    ${shown.length ? '<div class="h2">Coffres-forts</div>' : ''}
    ${shown.map(c => {
      const mine = docs.filter(n => coffreOf(n) === c);
      return `<section class="coffre" data-c="${c.id}"><div class="coffre-h"><span aria-hidden="true">${keys.has(c.salt) ? '🔓' : '🔒'}</span><strong class="grow">${esc(c.name)}</strong><span class="meta">${mine.length}</span>
        <button type="button" data-hint aria-label="Indice" title="Indice">💡</button><button type="button" data-more aria-label="Gérer ce coffre-fort" title="Gérer">⋯</button></div>
        <p class="meta coffre-line" data-hint-t hidden></p>${mine.length ? rows(mine) : '<p class="empty small">Vide.</p>'}</section>`;
    }).join('')}
    ${docs.length ? '' : '<p class="empty">Aucun document protégé.<br>Pour en protéger un : ouvre-le, touche son titre → « Protéger par mot de passe ».</p>'}</section>`;
  $('#co-new', app).onclick = coffreNewSheet;
  $$('.coffre', app).forEach(el => {
    const c = state.vaults.find(x => x.id === el.dataset.c);
    $('[data-hint]', el).onclick = () => showHint($('[data-hint-t]', el), c.hint);
    $('[data-more]', el).onclick = () => coffreSheet(c.id);
  });
  const line = $('.perso-line', app);
  if (line) { $('[data-hint]', line).onclick = () => showHint($('[data-hint-t]', line), p.hint); $('[data-more]', line).onclick = persoSheet; }
}
function coffreNewSheet() {
  if (!Vault.available()) return toast('Le chiffrement n’est pas disponible ici (il faut HTTPS ou localhost).');
  openSheet(`<h3>🔐 Nouveau coffre-fort</h3><form class="form">${PW_MEMO}${newCoffreFields()}
    <div class="row" style="margin-top:8px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Créer</button></div></form>`, card => {
    $('[data-no]', card).onclick = closeSheet;
    let busy = false;
    $('form', card).onsubmit = async e => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      const made = await createCoffre(e.target.elements);
      busy = false;
      if (made) { closeSheet(); render(); toast('Coffre-fort créé 🔐'); }
    };
  });
}
/** Gérer un coffre-fort. */
function coffreSheet(id) {
  const c = state.vaults.find(x => x.id === id); if (!c) return;
  const used = docsOf(c).length, open = keys.has(c.salt);
  openSheet(`<h3>${open ? '🔓' : '🔒'} ${esc(c.name)}</h3><div class="btn-list">
    <button data-a="lock">${open ? '🔒 Verrouiller' : '🔓 Déverrouiller'}</button>
    <button data-a="name">✏️ Renommer</button>
    <button data-a="hint">💡 Modifier l’indice</button>
    <button data-a="pw">🔑 Changer le mot de passe</button>
    ${used ? `<p class="meta">Pour supprimer ce coffre-fort, déplace ou supprime d’abord ses ${used} document${used > 1 ? 's' : ''}.</p>` : '<button class="btn-red" data-a="del">🗑 Supprimer ce coffre-fort vide</button>'}</div>`, card => {
    const act = {
      lock: () => {
        if (open) { closeSheet(); return lockCoffre(c); }
        openSheet('<div data-box></div>', x => passwordForm($('[data-box]', x), { c, p: c, hint: c.hint }, () => { closeSheet(); render(); }));
      },
      name: () => promptSheet('Renommer le coffre-fort', { label: 'Nom', value: c.name, okLabel: 'Renommer' }, v => { c.name = v.trim().slice(0, 80) || c.name; touch(c); save(); render(); }),
      hint: () => hintSheet(`Indice de « ${c.name} »`, c.hint, h => { c.hint = h; touch(c); }),
      pw: () => coffreChangeSheet(c),
      del: () => { closeSheet(); dropKey(c.salt); withUndo('Coffre-fort supprimé', () => kill(c)); render(); },
    };
    $$('[data-a]', card).forEach(b => (b.onclick = act[b.dataset.a]));
  });
}
function hintSheet(title, value, apply) {
  openSheet(`<h3>💡 ${esc(title)}</h3><form class="form">${hintField(value || '')}
    <div class="row" style="margin-top:8px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Enregistrer</button></div></form>`, card => {
    $('[data-no]', card).onclick = closeSheet;
    $('form', card).onsubmit = e => {
      e.preventDefault();
      const f = e.target.elements, err = hintError(f.h.value); if (err) return toast(err);
      apply(f.h.value.trim()); save(); closeSheet(); toast('Indice enregistré ✓'); render();
    };
  });
}
/** Fenêtre « changer un mot de passe » : change(champs) fait le travail. */
function changeSheet(title, hint, change) {
  openSheet(`<h3>🔑 ${esc(title)}</h3><form class="form">
    <label>Mot de passe actuel<input type="password" name="o" autocomplete="current-password"></label>
    <label>Nouveau (8 caractères minimum)<input type="password" name="a" autocomplete="new-password"></label>
    <label>Confirmer le nouveau<input type="password" name="b" autocomplete="new-password"></label>
    ${hintField(hint || '')}
    <div class="row" style="margin-top:8px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Changer</button></div></form>`, card => {
    $('[data-no]', card).onclick = closeSheet;
    let busy = false;
    $('form', card).onsubmit = async e => {
      e.preventDefault();
      const f = e.target.elements;
      const err = passwordError(f); if (err) return toast(err);
      if (busy) return;
      busy = true;
      try { await change(f); }
      catch (x) { toast('Changement impossible : un document n’est pas déchiffrable. Rien n’a été modifié.'); }
      finally { busy = false; }
    };
  });
}
const changed = () => { lockedView = null; save(); Hist.clear(); closeSheet(); toast('Mot de passe changé ✓'); render(); };
/** Ce qu'un coffre chiffre : [{ kid, enc, set(enc, kid) }]. */
const holdersOf = c => (c.id === PERSO
  ? live(state.secrets).map(s => ({ kid: s.kid, enc: s.enc, set: (enc, kid) => { s.enc = enc; s.kid = kid; touch(s); } }))
  : docsOf(c).map(n => ({ kid: kidOf(n), enc: n.lock.enc, set: (enc, kid) => { n.lock.enc = enc; n.lock.kid = kid; touch(n); } })));
function coffreChangeSheet(c) {
  changeSheet(`Mot de passe de « ${c.name} »`, c.hint, async f => {
    const oldKey = await Vault.unlock(f.o.value, c);
    if (!oldKey) return toast('Mot de passe actuel incorrect.');
    const prev = { salt: c.salt, iter: c.iter, check: c.check };
    await unsealSounds(prev.salt, oldKey);
    // ce qui est resté sur un mot de passe encore plus ancien ne suit que si sa clé est connue
    const items = holdersOf(c).filter(h => h.kid === prev.salt || keys.has(h.kid));
    const plain = [];
    for (const h of items) plain.push(await Vault.decrypt(h.kid === prev.salt ? oldKey : keys.get(h.kid), h.enc));
    const { vault, key } = await Vault.create(f.a.value);
    const encs = []; for (const x of plain) encs.push(await Vault.encrypt(key, x));
    items.forEach((h, i) => h.set(encs[i], vault.salt));
    Object.assign(c, { salt: vault.salt, iter: vault.iter, check: vault.check, hint: f.h.value.trim(), old: [prev, ...(c.old || [])].slice(0, 10) });
    touch(c); dropKey(prev.salt); await setKey(c.salt, key); changed();
  });
}
/** Nouveau mot de passe (et indice) d'un document protégé séparément. */
function ownChangeSheet(id) {
  const n = noteById(id); if (!n || !n.lock || !n.lock.own) return;
  changeSheet('Mot de passe de ce document', n.lock.own.hint, async f => {
    const x = noteById(id); if (!x || !x.lock || !x.lock.own) return;
    const prev = x.lock.own, oldKey = await Vault.unlock(f.o.value, prev);
    if (!oldKey) return toast('Mot de passe actuel incorrect.');
    await unsealSounds(prev.salt, oldKey);
    const data = await Vault.decrypt(oldKey, x.lock.enc), made = await createOwn(f.a.value, f.h.value);
    x.lock = lockFor({ kid: made.own.salt, own: made.own }, await Vault.encrypt(made.key, data), x.lock.aud);
    touch(x); dropKey(prev.salt); askOk = id; changed();
  });
}

/* ---------- Documents protégés ---------- */
const askField = n => `<label class="row" style="gap:8px"><input type="checkbox" name="ask" style="width:auto" ${n.ask ? 'checked' : ''}><span>Demander le mot de passe à chaque ouverture</span></label>`;
const setAsk = (n, on) => { if (on) n.ask = true; else delete n.ask; };
function protectNote(note) {
  const id = note.id, n = noteById(id);
  if (!n || n.lock) return;
  if (!Vault.available()) return toast('Le chiffrement n’est pas disponible ici (il faut HTTPS ou localhost).');
  const versions = n.type === 'checklist' ? versionsOf(n).length : 0;
  openSheet(`<h3>🔐 Protéger par mot de passe</h3><p class="meta">Les exports .json et copies faits auparavant restent en clair.</p>
    ${versions ? `<p class="meta">⚠️ ${countLabel(versions, 'version archivée')} de cette check-liste ${versions > 1 ? 'restent' : 'reste'} en clair.</p>` : ''}<div data-box></div>`, card => {
    protectionChooser($('[data-box]', card), { okLabel: 'Protéger', extra: askField(n), onCancel: closeSheet }, async (target, f) => {
      const x = noteById(id); if (!x || x.lock) return;
      const ask = f.ask.checked, enc = await Vault.encrypt(target.key, x.data);
      x.lock = lockFor(target, enc, Core.audioIds(x));
      x.data = Core.emptyData(x.type);
      setAsk(x, ask); touch(x); save();
      Hist.forget('n:' + id);   // l'historique contenait le texte en clair
      askOk = id; lockedView = null; closeSheet(); render(); toast(placedMessage(target));
    });
  });
}
/** Mot de passe du document saisi (et re-saisi s'il le demande à chaque ouverture), puis then(). */
function requireOpen(n, then) {
  const prot = protectionOf(n);
  if (!prot) return toast('Coffre-fort introuvable sur cet appareil.');
  if (!needsPassword(n)) return then();
  openSheet('<div data-box></div>', card => passwordForm($('[data-box]', card), prot, () => { askOk = n.id; closeSheet(); then(); }));
}
function protectionSheet(note) {
  const id = note.id;
  requireOpen(note, () => {
    const n = noteById(id); if (!n || !n.lock) return;
    const c = coffreOf(n);
    openSheet(`<h3>🔐 Protection</h3><p class="meta">${c ? `Rangé dans le coffre-fort « <b>${esc(c.name)}</b> ».` : 'Ce document a <b>son propre mot de passe</b>.'}</p><form class="form">${askField(n)}
      <div class="row" style="margin-top:8px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Enregistrer</button></div></form>
      <div class="btn-list" style="margin-top:8px">${c ? '' : '<button type="button" data-pw>🔑 Changer son mot de passe ou son indice</button>'}
      <button type="button" data-move>🗄️ ${c ? 'Changer de coffre-fort ou de mot de passe' : 'Ranger dans un coffre-fort'}</button>
      <button type="button" data-lock>🔒 Verrouiller ${c ? 'ce coffre-fort' : 'ce document'}</button><button type="button" data-off>Retirer la protection</button></div>`, card => {
      $('[data-no]', card).onclick = closeSheet;
      $('[data-lock]', card).onclick = () => { closeSheet(); if (c) lockCoffre(c); else lockDoc(n); };
      $('[data-move]', card).onclick = () => moveSheet(id);
      const pw = $('[data-pw]', card); if (pw) pw.onclick = () => ownChangeSheet(id);
      const form = $('form', card);
      form.onsubmit = e => { e.preventDefault(); const x = noteById(id); if (!x) return; setAsk(x, form.elements.ask.checked); touch(x); save(); askOk = id; closeSheet(); render(); toast('Protection enregistrée ✓'); };
      $('[data-off]', card).onclick = () => confirmSheet('Retirer la protection ? Le contenu ne sera plus chiffré.', 'Retirer', async () => {
        const x = noteById(id); if (!x || !x.lock || !keyFor(x)) return;
        let data;
        try { data = await Vault.decrypt(keyFor(x), x.lock.enc); } catch (e) { return toast('Impossible de déchiffrer ce document.'); }
        if (x.lock.own) dropKey(x.lock.kid);
        x.data = Core.cleanData(x.type, data); delete x.lock; delete x.ask; touch(x); save();
        Hist.forget('n:' + id); lockedView = null; render(); toast('Protection retirée.');
      });
    });
  });
}
/** Range un document protégé dans un coffre-fort, ou (s'il est dans un coffre) lui donne son propre mot de passe : rechiffré. */
function moveSheet(id) {
  const n = noteById(id); if (!n) return;
  const from = coffreOf(n);
  openSheet(`<h3>🗄️ ${from ? 'Changer de protection' : 'Ranger dans un coffre-fort'}</h3><div data-box></div>`, card => {
    protectionChooser($('[data-box]', card), { current: from, own: !!from, okLabel: 'Valider', onCancel: closeSheet }, async target => {
      const x = noteById(id); if (!x || !x.lock) return;
      const oldKey = keyFor(x), oldOwn = x.lock.own;
      if (!oldKey) return toast('Document verrouillé : rouvre-le d’abord.');
      let enc;
      try { enc = await Vault.encrypt(target.key, await Vault.decrypt(oldKey, x.lock.enc)); } catch (e) { return toast('Impossible de déchiffrer ce document.'); }
      x.lock = lockFor(target, enc, x.lock.aud); touch(x); save();
      if (oldOwn) dropKey(oldOwn.salt);
      Hist.forget('n:' + id); lockedView = null; askOk = id; closeSheet(); render(); toast(placedMessage(target));
    });
  });
}
/** Le document avec son contenu en clair, pour les éditeurs habituels : chaque modification (touch) rechiffre et enregistre. */
function openedNote(id, type, data) {
  let seq = 0;
  const view = { id, ct: '', proxy: null };
  const persist = async () => {
    const my = ++seq, real = noteById(id), kid = real && real.lock && kidOf(real), key = kid && keys.get(kid);
    if (!key) return toast('Document verrouillé : dernière modification non enregistrée.');
    const aud = Core.audioIds({ type, data }), enc = await Vault.encrypt(key, data);
    const x = noteById(id);
    if (my !== seq || !x || !x.lock || kidOf(x) !== kid) return;
    x.lock = { ...x.lock, enc, aud }; delete x.lock.fiche; view.ct = enc.ct; touch(x); save();
  };
  const real = () => noteById(id) || {};
  view.proxy = { id, type, data,
    get title() { return real().title || ''; }, get fav() { return !!real().fav; }, get keep() { return real().keep; }, get until() { return real().until; }, get binders() { return real().binders; },
    get updatedAt() { return real().updatedAt; }, set updatedAt(v) { persist(); } };
  return view;
}
/** Corps d'un document protégé. */
function bodyLocked(box, n, refreshTags) {
  const draw = view => (BODY[n.type] || bodyItems)(box, view.proxy, refreshTags);
  const msg = t => { box.innerHTML = `<p class="empty">${t}</p>`; };
  if (!Vault.available()) return msg('Le chiffrement n’est pas disponible ici (il faut une connexion HTTPS ou localhost).');
  const prot = protectionOf(n);
  if (!prot) return msg('⚠️ Le coffre-fort de ce document est introuvable sur cet appareil (synchronisation en cours ?).');
  if (needsPassword(n)) return passwordForm(box, prot, () => { askOk = n.id; render(); });
  if (lockedView && lockedView.id === n.id && lockedView.ct === n.lock.enc.ct) return draw(lockedView);
  const tok = renderTok, enc = n.lock.enc, kid = kidOf(n);
  Vault.decrypt(keys.get(kid), enc).then(data => {
    if (tok !== renderTok || !keys.has(kid)) return;
    lockedView = openedNote(n.id, n.type, Core.cleanData(n.type, data)); lockedView.ct = enc.ct;
    draw(lockedView);
  }).catch(() => { if (tok === renderTok) msg('⚠️ Impossible de déchiffrer ce document.'); });
}
