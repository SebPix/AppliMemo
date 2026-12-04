/* Coffre à mots de passe : verrouillage, création / changement du mot de passe, indication, et page d'une note chiffrée.
 * Le chiffrement lui-même est dans vault.js. */
'use strict';

/* ---------- Verrouillage ---------- */
let vaultKey = null, lockTimer = null;
function armLock() { clearTimeout(lockTimer); if (vaultKey && prefs.lockMin > 0) lockTimer = setTimeout(() => lockVault(), prefs.lockMin * 60000); }
async function unlockVault(pw) {
  const k = await Vault.unlock(pw, state.vault);
  if (!k) return false;
  vaultKey = k; armLock(); return true;
}
function lockVault(silent) {
  if (!vaultKey) return;
  vaultKey = null; clearTimeout(lockTimer);
  if (!silent) toast('Coffre verrouillé 🔒');
  const r = parseRoute(); if (r.name === 'note' || r.name === 'reglages') render();
}
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, () => { if (vaultKey) armLock(); }, true));
document.addEventListener('visibilitychange', () => { if (document.hidden && prefs.lockMin === 0) lockVault(true); });

/** Champ « indication » : sert à se souvenir du mot de passe ; stockée EN CLAIR (visible coffre verrouillé), donc jamais le mot de passe lui-même. */
const hintField = v => `<label>Indication pour te rappeler du mot de passe<input type="text" name="h" maxlength="200" value="${esc(v)}" autocomplete="off" placeholder="ex. prénom du chat + année de naissance"></label>
  <p class="meta">⚠️ Cette indication reste <b>lisible sans déverrouiller le coffre</b> (et figure dans les exports .json) : n’y écris pas le mot de passe, juste de quoi te le rappeler.</p>`;
const hintError = (hint, pw) => {
  const h = (hint || '').trim();
  if (!h) return 'Écris une indication pour te rappeler du mot de passe.';
  if (pw && h.toLowerCase().includes(pw.toLowerCase())) return 'L’indication ne doit pas contenir le mot de passe lui-même.';
  return '';
};
/** Modifier l'indication sans changer le mot de passe. */
function vaultHintSheet() {
  openSheet(`<h3>💡 Indication du mot de passe</h3><form class="form">${hintField(state.vault.hint || '')}
    <div class="row" style="margin-top:8px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Enregistrer</button></div></form>`, c => {
    $('[data-no]', c).onclick = closeSheet;
    $('form', c).onsubmit = e => {
      e.preventDefault();
      const err = hintError(e.target.h.value); if (err) return toast(err);
      state.vault.hint = e.target.h.value.trim(); state.vault.updatedAt = now(); save(); closeSheet(); toast('Indication enregistrée ✓'); render();
    };
  });
}

function vaultSetupSheet(onDone) {
  openSheet(`<h3>🔐 Mot de passe du coffre</h3><form class="form">
    <label>Mot de passe (8 caractères minimum)<input type="password" name="a" autocomplete="new-password"></label>
    <label>Confirmer<input type="password" name="b" autocomplete="new-password"></label>
    ${hintField('')}
    <label class="row" style="gap:8px"><input type="checkbox" name="ok" style="width:auto"><span>Je comprends qu’il ne peut <strong>pas être récupéré</strong> : sans lui, le contenu est perdu.</span></label>
    <div class="row" style="margin-top:8px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Créer</button></div></form>`, c => {
    $('[data-no]', c).onclick = closeSheet;
    $('form', c).onsubmit = async e => {
      e.preventDefault();
      const f = e.target;
      if (f.a.value.length < 8) return toast('8 caractères minimum.');
      if (f.a.value !== f.b.value) return toast('Les deux saisies diffèrent.');
      const h = hintError(f.h.value, f.a.value); if (h) return toast(h);
      if (!f.ok.checked) return toast('Coche la case pour confirmer.');
      const { vault, key } = await Vault.create(f.a.value); vault.hint = f.h.value.trim();
      state.vault = vault; vaultKey = key; armLock(); save(); closeSheet(); toast('Coffre créé 🔐'); onDone && onDone();
    };
  });
}
function vaultChangeSheet() {
  openSheet(`<h3>Changer le mot de passe du coffre</h3><form class="form">
    <label>Mot de passe actuel<input type="password" name="o" autocomplete="current-password"></label>
    <label>Nouveau (8 caractères minimum)<input type="password" name="a" autocomplete="new-password"></label>
    <label>Confirmer le nouveau<input type="password" name="b" autocomplete="new-password"></label>
    ${hintField(state.vault.hint || '')}
    <div class="row" style="margin-top:8px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Changer</button></div></form>`, c => {
    $('[data-no]', c).onclick = closeSheet;
    $('form', c).onsubmit = async e => {
      e.preventDefault();
      const f = e.target;
      if (f.a.value.length < 8) return toast('8 caractères minimum.');
      if (f.a.value !== f.b.value) return toast('Les deux saisies diffèrent.');
      const he = hintError(f.h.value, f.a.value); if (he) return toast(he);
      const oldKey = await Vault.unlock(f.o.value, state.vault);
      if (!oldKey) return toast('Mot de passe actuel incorrect.');
      const notes = liveNotes().filter(n => n.type === 'password' && n.data.enc);
      try {
        const plain = [];
        for (const n of notes) {
          if (n.data.kid && n.data.kid !== state.vault.salt) throw new Error('kid');
          plain.push(await Vault.decrypt(oldKey, n.data.enc));
        }
        const { vault, key } = await Vault.create(f.a.value); vault.hint = f.h.value.trim();
        const encs = []; for (const p of plain) encs.push(await Vault.encrypt(key, p));
        notes.forEach((n, i) => { n.data.enc = encs[i]; n.data.kid = vault.salt; touch(n); });
        state.vault = vault; vaultKey = key; armLock(); save(); closeSheet(); toast('Mot de passe changé ✓'); render();
      } catch (err) { toast('Changement impossible : une note n’est pas déchiffrable avec ce mot de passe. Rien n’a été modifié.'); }
    };
  });
}
/* ---------- Coffre de mots de passe (chiffré) ---------- */
async function bodyPassword(box, n) {
  const tok = renderTok;
  const msg = html => { box.innerHTML = html; };
  if (!Vault.available()) return msg('<p class="empty">Le chiffrement n’est pas disponible ici (il faut une connexion HTTPS ou localhost).</p>');
  if (!state.vault) {
    msg(`<div class="card"><h3 style="margin-top:0">🔐 Coffre à mots de passe</h3>
      <p>Ces notes sont chiffrées sur ton appareil avec un mot de passe supplémentaire, distinct de tout autre.</p>
      <p><strong>Il ne peut pas être récupéré</strong> : s’il est perdu, le contenu est définitivement illisible.</p>
      <button class="btn-gold" id="v-setup" style="width:100%">Créer mon mot de passe du coffre</button></div>`);
    return ($('#v-setup', box).onclick = () => vaultSetupSheet(() => render()));
  }
  if (!vaultKey) {
    msg(`<form class="card" id="v-form"><h3 style="margin-top:0">🔒 Coffre verrouillé</h3>
      <input type="password" id="v-pw" placeholder="Mot de passe du coffre" autocomplete="current-password">
      <button class="btn-gold" type="submit" style="width:100%;margin-top:10px">Déverrouiller</button>
      <button type="button" id="v-hint" style="width:100%;margin-top:8px">💡 Indice</button><p id="v-hint-t" class="meta" hidden style="margin-top:8px"></p></form>`);
    $('#v-hint', box).onclick = () => { const p = $('#v-hint-t', box); p.hidden = !p.hidden; p.textContent = state.vault.hint || 'Aucune indication enregistrée (⚙︎ Préférences → Mots de passe).'; };
    const input = $('#v-pw', box); setTimeout(() => input.focus(), 80);
    return ($('#v-form', box).onsubmit = async e => {
      e.preventDefault();
      if (await unlockVault(input.value)) render(); else { toast('Mot de passe incorrect.'); input.select(); }
    });
  }
  let data = { items: [] };
  if (n.data.enc) {
    if (n.data.kid && n.data.kid !== state.vault.salt) return msg('<p class="empty">⚠️ Cette note a été chiffrée avec un autre mot de passe de coffre (créé sur un autre appareil ?).</p>');
    try { data = await Vault.decrypt(vaultKey, n.data.enc); } catch (e) { return msg('<p class="empty">⚠️ Impossible de déchiffrer cette note.</p>'); }
    if (!data || !Array.isArray(data.items)) data = { items: [] };
  }
  if (tok !== renderTok || !vaultKey) return;
  let seq = 0, q = '';
  const persist = async () => {
    const my = ++seq, key = vaultKey; if (!key) return;
    const enc = await Vault.encrypt(key, data);
    if (my !== seq) return;
    n.data.enc = enc; n.data.kid = state.vault.salt; touch(n); save();
  };
  const draw = () => {
    const f = norm(q);
    const list = data.items.filter(it => !f || norm(it.site + ' ' + it.login).includes(f)).sort((a, b) => a.site.localeCompare(b.site, 'fr'));
    $('#p-list', box).innerHTML = list.length ? list.map(it => `<div class="card item" data-id="${it.id}"><div class="grow" data-edit style="cursor:pointer;min-width:0">
      <strong>${esc(it.site || '(sans nom)')}</strong><div class="meta">${esc(it.login)}</div><div class="meta pw" hidden>${esc(it.pwd)}</div></div>
      <button data-show aria-label="Afficher">👁</button><button data-cl aria-label="Copier l’identifiant">👤</button><button data-cp aria-label="Copier le mot de passe">🔑</button></div>`).join('')
      : `<p class="empty">${data.items.length ? 'Aucun résultat.' : 'Aucune entrée.'}</p>`;
    $$('#p-list .card', box).forEach(el => {
      const it = data.items.find(x => x.id === el.dataset.id);
      $('[data-edit]', el).onclick = () => pwSheet(it);
      $('[data-show]', el).onclick = () => { const p = $('.pw', el); p.hidden = !p.hidden; };
      $('[data-cl]', el).onclick = () => copyText(it.login, 'Identifiant copié');
      $('[data-cp]', el).onclick = () => { copyText(it.pwd, 'Mot de passe copié (effacé dans 30 s)'); setTimeout(() => navigator.clipboard.writeText('').catch(() => {}), 30000); };
    });
  };
  const pwSheet = it => {
    openSheet(`<h3>${it ? 'Modifier' : 'Nouvelle entrée'}</h3><form class="form">
      <label>Site / service<input name="site" value="${esc(it?.site)}" autocomplete="off"></label>
      <label>Identifiant<input name="login" value="${esc(it?.login)}" autocomplete="off" autocapitalize="off"></label>
      <label>Mot de passe<div class="row"><input name="pwd" id="pw-f" class="grow" value="${esc(it?.pwd)}" autocomplete="off" autocapitalize="off"><button type="button" data-gen>🎲</button></div></label>
      <label>Note<textarea name="note" rows="3" style="min-height:70px">${esc(it?.note)}</textarea></label>
      <div class="row" style="margin-top:8px">${it ? '<button type="button" class="btn-red" data-del>🗑</button>' : ''}<button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Enregistrer</button></div></form>`, c => {
      $('[data-no]', c).onclick = closeSheet;
      $('[data-gen]', c).onclick = () => { $('#pw-f', c).value = Vault.generate(18); };
      const del = $('[data-del]', c);
      if (del) del.onclick = () => confirmSheet('Supprimer cette entrée ? (définitif)', 'Supprimer', () => { data.items.splice(data.items.indexOf(it), 1); persist(); draw(); });
      $('form', c).onsubmit = e => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target).entries());
        if (it) Object.assign(it, fd); else data.items.push({ id: uid(), ...fd });
        closeSheet(); persist(); draw();
      };
    });
  };
  msg(`<div class="row" style="margin-bottom:10px"><input type="search" id="p-q" class="grow" placeholder="Filtrer…">
    <button id="p-lock" title="Verrouiller">🔒</button><button class="btn-green" id="p-add">＋ Ajouter</button></div><div id="p-list"></div>`);
  $('#p-q', box).oninput = e => { q = e.target.value; draw(); };
  $('#p-add', box).onclick = () => pwSheet(null);
  $('#p-lock', box).onclick = () => lockVault();
  draw();
}
