/* « Mes mots de passe » : les mots de passe personnels (comptes, sites…), à part des documents de l'appli.
 *  - Protégés d'office par leur propre mot de passe et un indice : le coffre spécial state.vaults « perso », redemandé à chaque
 *    ouverture de la rubrique (désactivable), puis la double vérification si elle est activée (mfa.js).
 *  - Chaque entrée et chaque dossier (catégorie, sous-catégorie) est chiffré à part : state.secrets = { id, enc, kid }. La synchro
 *    fusionne ainsi élément par élément, et rien, pas même le nom d'un dossier, n'est lisible sans le mot de passe.
 *      entrée  { t:'e', title, site, login, pwd, tip, note, folder }        dossier  { t:'f', name, parent } */
'use strict';

const PERSO = 'perso';
const persoCoffre = () => state.vaults.find(c => c.id === PERSO && !c.deletedAt);
/** Mot de passe à ne jamais mémoriser sur l'appareil. */
const asksEachTime = salt => { const f = findCoffre(salt); return !!(f && f.c.id === PERSO && f.c.ask !== false); };
const persoSalts = c => [c.salt, ...(c.old || []).map(p => p.salt)];
const mdp = { cache: new Map(), items: [], q: '', pendingAdd: false, hiddenAt: 0 };
const forgetClear = () => { mdp.cache.clear(); mdp.items = []; mdp.q = ''; };

function lockPerso(silent) {
  const c = persoCoffre(); forgetClear(); Mfa.reset(); if (!c) return;
  persoSalts(c).forEach(dropKey);
  if (!silent) toast('Mes mots de passe verrouillés 🔒');
  redrawSecrets();
}
// quitter la rubrique la referme ; l'appli laissée plus d'une minute en arrière-plan aussi
window.addEventListener('hashchange', () => {
  if (parseRoute().name === 'mdp') return;
  forgetClear(); mdp.pendingAdd = false; Mfa.reset();
  const c = persoCoffre(); if (c && c.ask !== false) persoSalts(c).forEach(dropKey);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { mdp.hiddenAt = Date.now(); return; }
  const c = persoCoffre();
  if (c && keys.has(c.salt) && Date.now() - mdp.hiddenAt > 60000 && (c.ask !== false || c.mfa)) { closeSheet(); if (c.ask !== false) lockPerso(true); else { forgetClear(); Mfa.reset(); redrawSecrets(); } }
});

/* ---------- Données ---------- */
function cleanSecret(x) {
  x = x && typeof x === 'object' ? x : {};
  const s = (v, n = 500) => (typeof v === 'string' ? v.slice(0, n) : '');
  if (x.t === 'f') return { t: 'f', name: s(x.name, 80) || 'Dossier', parent: s(x.parent, 40) };
  return { t: 'e', title: s(x.title, 200), site: s(x.site, 2000), login: s(x.login), pwd: s(x.pwd, 2000), tip: s(x.tip), note: s(x.note, 20000), folder: s(x.folder, 40) };
}
/** Déchiffre ce qui peut l'être → { stale : empreinte d'un ancien mot de passe nécessaire, unread : éléments illisibles }. */
async function loadSecrets() {
  const c = persoCoffre(), out = [];
  let stale = '', unread = 0, moved = 0;
  for (const s of live(state.secrets)) {
    const key = keys.get(s.kid);
    if (!key) { stale = s.kid; unread++; continue; }
    let hit = mdp.cache.get(s.id);
    if (!hit || hit.ct !== s.enc.ct) {
      try { hit = { ct: s.enc.ct, v: cleanSecret(await Vault.decrypt(key, s.enc)) }; } catch (e) { unread++; continue; }
      mdp.cache.set(s.id, hit);
    }
    if (s.kid !== c.salt && keys.has(c.salt)) {   // resté sous un ancien mot de passe : rechiffré avec l'actuel
      s.enc = await Vault.encrypt(keys.get(c.salt), hit.v); s.kid = c.salt; touch(s); hit.ct = s.enc.ct; moved++;
    }
    out.push({ id: s.id, ...hit.v });
  }
  if (moved) save();
  mdp.items = out;
  return { stale, unread };
}
/** Chiffre et enregistre un élément (id vide : nouveau) → son identifiant, ou ''. */
async function saveSecret(id, value) {
  const c = persoCoffre(), key = c && keys.get(c.salt);
  if (!key) { toast('Verrouillé : rien n’a été enregistré.'); return ''; }
  const v = cleanSecret(value), enc = await Vault.encrypt(key, v);
  let s = id && state.secrets.find(x => x.id === id);
  if (!s) { s = { id: id || uid() }; state.secrets.push(s); }
  delete s.deletedAt;
  Object.assign(s, { enc, kid: c.salt }); touch(s);
  mdp.cache.set(s.id, { ct: enc.ct, v });
  const i = mdp.items.findIndex(x => x.id === s.id), item = { id: s.id, ...v };
  if (i < 0) mdp.items.push(item); else mdp.items[i] = item;
  save();
  return s.id;
}
/** Suppression : la trace qui reste (pour la synchro) ne contient plus rien. */
function eraseSecret(id) { const s = state.secrets.find(x => x.id === id); if (s) { kill(s); delete s.enc; delete s.kid; } }

/* ---------- Catégories (dossiers) ---------- */
const mdpFolders = () => new Map(mdp.items.filter(x => x.t === 'f').map(f => [f.id, f]));
/** Dossier parent effectif ('' : premier niveau ; une boucle ou un parent disparu y ramène). */
const upOf = (map, f) => Core.binderParent(map, f);
const folderOf = (map, e) => (map.has(e.folder) ? e.folder : '');
const byName = (a, b) => (a.name || a.title).localeCompare(b.name || b.title, 'fr');
const childFolders = (map, id) => [...map.values()].filter(f => upOf(map, f) === id).sort(byName);
/** [{ f, depth }] dans l'ordre de l'arborescence. */
const folderTree = (map, id = '', depth = 0) => childFolders(map, id).flatMap(f => [{ f, depth }, ...folderTree(map, f.id, depth + 1)]);
function folderChain(map, id) { const out = []; for (let f = map.get(id); f && out.length < 30; f = map.get(upOf(map, f))) out.unshift(f); return out; }
const folderPath = (map, id) => folderChain(map, id).map(f => f.name).join(' › ');
const countIn = (map, id) => mdp.items.filter(e => e.t === 'e' && folderOf(map, e) === id).length + childFolders(map, id).reduce((n, f) => n + countIn(map, f.id), 0);
/** Pour la flèche « page précédente » (le dossier n'est connu que déverrouillé). */
function mdpParent(id) { const map = mdpFolders(), f = map.get(id); return f ? upOf(map, f) : ''; }
const folderOptions = (map, selected, skip = '') => `<option value="">Au premier niveau</option>${folderTree(map)
  .filter(({ f }) => !skip || !folderChain(map, f.id).some(x => x.id === skip))
  .map(({ f, depth }) => `<option value="${f.id}" ${f.id === selected ? 'selected' : ''}>${'— '.repeat(depth)}${esc(f.name)}</option>`).join('')}`;

/* ---------- Fenêtres ---------- */
function entrySheet(entry, folder = '') {
  const map = mdpFolders(), e = entry || { folder };
  openSheet(`<h3>${entry ? 'Modifier' : '🔑 Nouveau mot de passe'}</h3><form class="form" novalidate>
    <label>Intitulé<input type="text" name="title" value="${esc(e.title)}" autocomplete="off" placeholder="ex. Banque, Messagerie…"></label>
    <label>Site web (s’il y en a un)<input type="text" name="site" value="${esc(e.site)}" inputmode="url" autocomplete="off" autocapitalize="off" placeholder="https://…"></label>
    <label>Identifiant (facultatif)<input type="text" name="login" value="${esc(e.login)}" autocomplete="off" autocapitalize="off"></label>
    <label>Mot de passe<div class="row"><input type="password" name="pwd" class="grow" value="${esc(e.pwd)}" autocomplete="new-password" autocapitalize="off"><button type="button" data-eye aria-label="Afficher">👁</button><button type="button" data-gen aria-label="Générer un mot de passe" title="Générer">🎲</button></div></label>
    <label>Indice<input type="text" name="tip" value="${esc(e.tip)}" autocomplete="off"></label>
    <label>Note<textarea name="note" rows="3" style="min-height:70px">${esc(e.note)}</textarea></label>
    <label>Catégorie<select name="folder">${folderOptions(map, folderOf(map, e))}<option value="__new">＋ Nouvelle catégorie…</option></select></label>
    <label data-new hidden>Nom de la nouvelle catégorie<input type="text" name="cat" maxlength="80" autocomplete="off"></label>
    <label data-new hidden>Placée dans<select name="catIn">${folderOptions(map, folderOf(map, e))}</select></label>
    <div class="row" style="margin-top:8px">${entry ? '<button type="button" class="btn-red" data-del aria-label="Supprimer">🗑</button>' : ''}<button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Enregistrer</button></div></form>`, c => {
    const f = $('form', c), el = f.elements;
    if (!entry) setTimeout(() => el.title.focus(), 60);
    el.folder.onchange = () => $$('[data-new]', c).forEach(x => (x.hidden = el.folder.value !== '__new'));
    $('[data-eye]', c).onclick = () => { el.pwd.type = el.pwd.type === 'password' ? 'text' : 'password'; };
    $('[data-gen]', c).onclick = () => { el.pwd.value = Vault.generate(18); el.pwd.type = 'text'; };
    $('[data-no]', c).onclick = closeSheet;
    const del = $('[data-del]', c);
    if (del) del.onclick = () => { closeSheet(); withUndo('Mot de passe supprimé', () => eraseSecret(entry.id)); render(); };
    let busy = false;
    f.onsubmit = async ev => {
      ev.preventDefault();
      if (busy) return;
      const title = el.title.value.trim();
      if (!title) return toast('Donne un intitulé.');
      if (el.folder.value === '__new' && !el.cat.value.trim()) return toast('Donne un nom à la catégorie.');
      busy = true;
      let target = el.folder.value;
      if (target === '__new') target = await saveSecret('', { t: 'f', name: el.cat.value.trim(), parent: el.catIn.value });
      const id = await saveSecret(entry ? entry.id : '', { t: 'e', title, site: el.site.value.trim(), login: el.login.value.trim(), pwd: el.pwd.value, tip: el.tip.value.trim(), note: el.note.value, folder: target });
      busy = false;
      if (id) { closeSheet(); render(); toast('Enregistré ✓'); }
    };
  });
}
function newFolderSheet(parent = '') {
  const map = mdpFolders();
  openSheet(`<h3>📁 ${parent ? 'Nouveau sous-dossier' : 'Nouveau dossier'}</h3><form class="form"><label>Nom<input type="text" name="name" maxlength="80" autocomplete="off" placeholder="ex. Banques, Travail…"></label>
    <label>Placé dans<select name="parent">${folderOptions(map, parent)}</select></label>
    <div class="row" style="margin-top:8px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Créer</button></div></form>`, c => {
    const el = $('form', c).elements;
    setTimeout(() => el.name.focus(), 60);
    $('[data-no]', c).onclick = closeSheet;
    $('form', c).onsubmit = async e => {
      e.preventDefault();
      const name = el.name.value.trim(); if (!name) return toast('Donne un nom au dossier.');
      if (childFolders(map, el.parent.value).some(f => norm(f.name) === norm(name))) return toast('Un dossier porte déjà ce nom à cet endroit.');
      if (await saveSecret('', { t: 'f', name, parent: el.parent.value })) { closeSheet(); render(); }
    };
  });
}
const renameFolder = f => promptSheet('Renommer le dossier', { label: 'Nom', value: f.name, okLabel: 'Renommer' }, async v => {
  if (v.trim() && await saveSecret(f.id, { ...f, name: v.trim() })) render();
});
function moveFolder(f) {
  const map = mdpFolders();
  openSheet(`<h3>📂 Déplacer « ${esc(f.name)} »</h3><form class="form"><label>Placé dans<select name="parent">${folderOptions(map, upOf(map, f), f.id)}</select></label>
    <div class="row" style="margin-top:8px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Déplacer</button></div></form>`, c => {
    $('[data-no]', c).onclick = closeSheet;
    $('form', c).onsubmit = async e => { e.preventDefault(); if (await saveSecret(f.id, { ...f, parent: e.target.elements.parent.value })) { closeSheet(); render(); } };
  });
}
/** Supprime un dossier : ses mots de passe et sous-dossiers remontent d'un niveau (rien d'autre n'est effacé). */
function deleteFolder(f) {
  confirmSheet(`Supprimer le dossier « ${f.name} » ? Son contenu remonte d’un niveau.`, 'Supprimer', async () => {
    const map = mdpFolders(), up = upOf(map, f), key = keys.get(persoCoffre()?.salt);
    if (!key) return toast('Verrouillé.');
    const moved = mdp.items.filter(x => (x.t === 'e' ? x.folder === f.id : upOf(map, x) === f.id));
    const changes = [];
    for (const x of moved) { const { id, ...v } = x; changes.push([id, await Vault.encrypt(key, cleanSecret(x.t === 'e' ? { ...v, folder: up } : { ...v, parent: up }))]); }
    withUndo('Dossier supprimé', () => {
      changes.forEach(([id, enc]) => { const s = state.secrets.find(y => y.id === id); s.enc = enc; s.kid = persoCoffre().salt; touch(s); });
      eraseSecret(f.id);
    });
    nav(up ? '#/mdp/' + up : '#/mdp');
  });
}

/* ---------- L'espace lui-même ---------- */
function persoSetup(app) {
  app.innerHTML = `<div class="card"><h3 style="margin-top:0">🔑 Mes mots de passe</h3>
    <p>Un espace à part pour tes mots de passe personnels (comptes, sites…). Il est protégé d’office par son propre mot de passe.</p>
    <form class="form">${newPasswordFields()}
    <label class="row" style="gap:8px"><input type="checkbox" name="ask" style="width:auto" checked><span>Demander le mot de passe à chaque ouverture</span></label>
    <button class="btn-gold" type="submit" style="width:100%">Créer mon espace</button></form></div>`;
  let busy = false;
  $('form', app).onsubmit = async e => {
    e.preventDefault();
    const f = e.target.elements, err = newPasswordError(f); if (err) return toast(err);
    if (busy) return;
    busy = true;
    const ask = f.ask.checked, hint = f.h.value.trim(), { vault, key } = await Vault.create(f.a.value);
    busy = false;
    if (persoCoffre()) return render();
    state.vaults.push(touch({ id: PERSO, name: 'Mes mots de passe', salt: vault.salt, iter: vault.iter, check: vault.check, hint, ask }));
    setKey(vault.salt, key); save(); render(); toast('Espace créé 🔑'); Mfa.sheet();
  };
}
/** Mot de passe saisi et double vérification faite, puis then() (réglages touchés depuis la page « Coffres-forts »). */
function requirePerso(then) {
  const c = persoCoffre(); if (!c) return;
  const second = () => (Mfa.ok() ? then() : openSheet('<div data-box></div>', s => Mfa.gate($('[data-box]', s), () => { closeSheet(); then(); })));
  if (keys.has(c.salt)) return second();
  openSheet('<div data-box></div>', s => passwordForm($('[data-box]', s), { c, p: c, hint: c.hint }, () => { closeSheet(); second(); }));
}
/** Réglages du mot de passe d'accès (depuis la page « Coffres-forts »). */
function persoSheet() {
  const c = persoCoffre(); if (!c) return;
  openSheet(`<h3>🔑 Mot de passe de « Mes mots de passe »</h3><div class="btn-list"><button data-a="open">Ouvrir mes mots de passe</button><button data-a="pw">🔑 Changer ce mot de passe</button><button data-a="hint">💡 Modifier son indice</button><button data-a="mfa">🛡️ Double vérification</button></div>`, card => {
    const act = { open: () => { closeSheet(); nav('#/mdp'); }, pw: () => requirePerso(() => coffreChangeSheet(c)),
      hint: () => requirePerso(() => hintSheet('Indice de « Mes mots de passe »', c.hint, h => { c.hint = h; touch(c); })), mfa: () => requirePerso(() => Mfa.sheet()) };
    $$('[data-a]', card).forEach(b => (b.onclick = act[b.dataset.a]));
  });
}
function toggleAsk() {
  const c = persoCoffre(); if (!c) return;
  c.ask = c.ask === false; touch(c); save(); persistKeys(); render();
  toast(c.ask ? 'Le mot de passe sera demandé à chaque ouverture.' : 'Le mot de passe sera mémorisé sur cet appareil.');
}
/** ＋ Créer → « Mot de passe personnel » : la fenêtre de saisie s'ouvre une fois l'espace déverrouillé. */
function mdpAdd() { mdp.pendingAdd = true; nav('#/mdp'); }

VIEWS.mdp = (app, r) => {
  setTitle('MES MOTS DE PASSE');
  if (!Vault.available()) { app.innerHTML = '<p class="empty">Le chiffrement n’est pas disponible ici (il faut une connexion HTTPS ou localhost).</p>'; return; }
  const c = persoCoffre();
  if (!c) return persoSetup(app);
  if (!keys.has(c.salt)) { forgetClear(); Mfa.reset(); return passwordForm(app, { c, p: c, hint: c.hint }, () => render()); }
  if (!Mfa.ok()) { forgetClear(); return Mfa.gate(app, () => render()); }   // seconde étape : rien n'est déchiffré avant
  const tok = renderTok;
  loadSecrets().then(res => { if (tok === renderTok && keys.has(c.salt) && Mfa.ok()) drawMdp(app, c, r.id, res); });
};
function drawMdp(app, c, here, res) {
  const map = mdpFolders();
  if (here && !map.has(here)) return nav('#/mdp');
  const folder = map.get(here);
  if (folder) setNoteTitle({ icon: '📁', name: folder.name, sub: 'Mes mots de passe', onEdit: () => renameFolder(folder) });
  setActions([
    { icon: '＋', label: 'Mot de passe', fn: () => entrySheet(null, here) },
    { icon: '📁', label: here ? 'Sous-dossier' : 'Dossier', fn: () => newFolderSheet(here) },
    ...(folder ? [{ icon: '📂', label: 'Déplacer', fn: () => moveFolder(folder) }, { icon: '🗑', label: 'Supprimer le dossier', fn: () => deleteFolder(folder), cls: 'danger' }]
      : [{ icon: '💡', label: 'Indice d’accès', fn: () => hintSheet('Indice de « Mes mots de passe »', c.hint, h => { c.hint = h; touch(c); }) },
        { icon: '🔑', label: 'Changer le mot de passe', fn: () => coffreChangeSheet(c) },
        { icon: c.ask !== false ? '☑' : '☐', label: 'Demander à chaque ouverture', fn: toggleAsk },
        { icon: '🛡️', label: 'Double vérification', fn: () => Mfa.sheet() }]),
    { icon: '🔒', label: 'Verrouiller', fn: () => lockPerso() },
  ]);
  const entries = mdp.items.filter(x => x.t === 'e');
  app.innerHTML = `${folder ? `<div class="mdp-path"><a href="#/mdp">Mes mots de passe</a>${folderChain(map, here).map(f => `<span>›</span>${f.id === here ? `<b>${esc(f.name)}</b>` : `<a href="#/mdp/${f.id}">${esc(f.name)}</a>`}`).join('')}</div>` : ''}
    <div class="row mdp-top"><button class="btn-green grow" data-new>＋ Mot de passe</button><button class="grow" data-dir>📁 ＋ ${here ? 'Sous-dossier' : 'Dossier'}</button><button data-lock aria-label="Verrouiller" title="Verrouiller">🔒</button></div>
    ${entries.length ? searchHTML('mdp-q', 'Rechercher dans tous mes mots de passe…', mdp.q) : ''}
    ${res.stale ? `<button type="button" class="card mdp-banner" data-stale style="width:100%">⚠️ ${res.unread} élément(s) chiffré(s) avec un autre mot de passe : les ouvrir…</button>` : res.unread ? `<p class="meta">⚠️ ${res.unread} élément(s) illisible(s).</p>` : ''}
    ${!here && !Mfa.enabled() ? '<button type="button" class="card mdp-banner" data-mfa style="width:100%">🛡️ Active la double vérification (Face ID / Touch ID ou mail)</button>' : ''}
    <div id="mdp-old"></div><div id="mdp-list"></div>`;
  const card = e => `<div class="card item mdp-it" data-id="${e.id}"><div class="grow" data-edit><strong>${esc(e.title || '(sans intitulé)')}</strong>
      <div class="meta">${esc([e.site && hostOf(Core.safeUrl(e.site) || e.site), e.login, mdp.q && folderPath(map, folderOf(map, e))].filter(Boolean).join(' · '))}</div>
      <div class="meta mdp-pw" data-pw hidden></div><div class="meta" data-tip hidden></div></div>
    <button data-show aria-label="Afficher le mot de passe">👁</button>${e.login ? '<button data-cl aria-label="Copier l’identifiant" title="Copier l’identifiant">👤</button>' : ''}<button data-cp aria-label="Copier le mot de passe" title="Copier le mot de passe">📋</button>
    ${e.tip ? '<button data-hint aria-label="Indice">💡</button>' : ''}${Core.safeUrl(e.site) ? `<a class="btn" href="${esc(Core.safeUrl(e.site))}" target="_blank" rel="noopener noreferrer" aria-label="Ouvrir le site">↗</a>` : ''}</div>`;
  const draw = () => {
    const q = norm(mdp.q).trim(), box = $('#mdp-list', app);
    if (q) {
      const found = entries.filter(e => q.split(/\s+/).every(w => norm([e.title, e.site, e.login, e.tip, e.note, folderPath(map, folderOf(map, e))].join(' ')).includes(w))).sort(byName);
      box.innerHTML = found.map(card).join('') || '<p class="empty">Aucun résultat.</p>';
    } else {
      const dirs = childFolders(map, here), mine = entries.filter(e => folderOf(map, e) === here).sort(byName);
      box.innerHTML = dirs.map(f => `<a class="lrow mdp-dir" href="#/mdp/${f.id}"><span>📁</span><span class="grow"><strong>${esc(f.name)}</strong></span><span class="meta">${countIn(map, f.id)}</span><span aria-hidden="true">›</span></a>`).join('')
        + mine.map(card).join('') || `<p class="empty">${here ? 'Dossier vide.' : 'Aucun mot de passe.<br>Appuie sur « ＋ Mot de passe ».'}</p>`;
    }
    $$('.mdp-it', box).forEach(el => {
      const e = entries.find(x => x.id === el.dataset.id);
      $('[data-edit]', el).onclick = () => entrySheet(e);
      $('[data-show]', el).onclick = () => { const p = $('[data-pw]', el); p.hidden = !p.hidden; p.textContent = p.hidden ? '' : e.pwd || '(vide)'; };
      $('[data-cp]', el).onclick = () => { copyText(e.pwd, 'Mot de passe copié (effacé dans 30 s)'); setTimeout(() => navigator.clipboard.writeText('').catch(() => {}), 30000); };
      const cl = $('[data-cl]', el); if (cl) cl.onclick = () => copyText(e.login, 'Identifiant copié');
      const hint = $('[data-hint]', el); if (hint) hint.onclick = () => showHint($('[data-tip]', el), e.tip);
    });
  };
  draw();
  $('[data-new]', app).onclick = () => entrySheet(null, here);
  $('[data-dir]', app).onclick = () => newFolderSheet(here);
  $('[data-lock]', app).onclick = () => lockPerso();
  const mfa = $('[data-mfa]', app); if (mfa) mfa.onclick = () => Mfa.sheet();
  const q = $('#mdp-q', app); if (q) q.oninput = debounce(e => { mdp.q = e.target.value; draw(); }, 120);
  const stale = $('[data-stale]', app);
  if (stale) stale.onclick = () => { const found = findCoffre(res.stale); if (!found) return toast('Mot de passe d’origine inconnu.'); openSheet('<div data-box></div>', s => passwordForm($('[data-box]', s), { ...found, hint: found.c.hint }, () => { closeSheet(); render(); })); };
  if (!here) offerOldSheets(app);
  if (mdp.pendingAdd) { mdp.pendingAdd = false; entrySheet(null, here); }
}

/* ---------- Anciennes fiches de mots de passe (devenues des mémos protégés) : reprise ici ---------- */
async function oldSheets() {
  const out = [];
  for (const n of liveNotes()) {
    if (n.type !== 'divers' || !n.lock) continue;
    if (n.lock.fiche) { out.push(n); continue; }
    if (!keyFor(n)) continue;
    try { const d = await Vault.decrypt(keyFor(n), n.lock.enc); if (d && d.text === undefined && Array.isArray(d.items)) out.push(n); } catch (e) { /* illisible */ }
  }
  return out;
}
async function offerOldSheets(app) {
  const tok = renderTok, list = await oldSheets(), box = $('#mdp-old', app);
  if (!box || tok !== renderTok || !list.length) return;
  box.innerHTML = `<div class="card mdp-banner"><b>Anciennes fiches de mots de passe</b><p class="meta">Reprends leurs entrées ici (le code de leur coffre sera demandé).</p>
    <div class="btn-list">${list.map(n => `<button type="button" data-old="${n.id}">Reprendre « ${esc(noteTitle(n))} »</button>`).join('')}</div></div>`;
  $$('[data-old]', box).forEach(b => (b.onclick = () => takeOldSheet(b.dataset.old)));
}
function takeOldSheet(id) {
  const n = noteById(id); if (!n || !n.lock) return;
  requireOpen(n, async () => {
    const x = noteById(id); if (!x || !x.lock) return;
    let data;
    try { data = await Vault.decrypt(keyFor(x), x.lock.enc); } catch (e) { return toast('Impossible de déchiffrer cette fiche.'); }
    const items = data && Array.isArray(data.items) ? data.items : null;
    if (!items) return toast('Cette fiche a été modifiée : copie ses lignes à la main.');
    const title = noteTitle(x), folder = items.length ? await saveSecret('', { t: 'f', name: title, parent: '' }) : '';
    for (const it of items) await saveSecret('', { t: 'e', title: it.site || '(sans nom)', site: Core.safeUrl(it.site) ? it.site : '', login: it.login, pwd: it.pwd, tip: it.tip, note: it.note, folder });
    withUndo(`${items.length} mot(s) de passe repris ; fiche supprimée`, () => kill(noteById(id)));
    render();
  });
}
