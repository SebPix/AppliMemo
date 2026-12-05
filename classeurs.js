/* Classeurs : des dossiers que tu définis pour ranger notes et mémos. Un classeur peut en contenir d'autres.
 * Une note peut appartenir à plusieurs classeurs ; sans classeur, elle est « non classée ».
 * Données : state.binders = [{ id, name, parent, color, icon }] ; l'appartenance est portée par la note (n.binders = [id, …]).
 * Supprimer un classeur ne supprime ni ses notes ni ses sous-classeurs (ils remontent d'un niveau). */
'use strict';

const UNFILED = 'aucun';   // identifiant de page de « Non classé »
const liveBinders = () => live(state.binders).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
const binderById = id => live(state.binders).find(b => b.id === id);
const binderExists = id => id === UNFILED || !!binderById(id);

/* ---------- Couleur et icône ---------- */
const BINDER_COLORS = [['Rouge', '#d64545'], ['Orange', '#e8772e'], ['Jaune', '#f2c230'], ['Vert', '#2e9e5b'], ['Turquoise', '#12948a'],
  ['Bleu', '#3d7edb'], ['Violet', '#8e5bc4'], ['Rose', '#d6559a'], ['Brun', '#96694c'], ['Gris', '#6b7885']];
const BINDER_ICONS = ['📁', '🏠', '💼', '🎭', '🛒', '✈️', '🏖️', '🚗', '🍽️', '🎵', '🎨', '📚', '💡', '❤️', '⭐', '👨‍👩‍👧', '🐾', '🌱', '⚽', '🩺', '💶', '🔧', '🎁', '🎓', '📷', '🎬', '🧵', '🗓️', '🔑', '📌'];
const isImageIcon = v => /^data:/.test(v || '');
const iconHTML = v => (isImageIcon(v) ? `<img class="bicon" src="${esc(v)}" alt="">` : esc(v || '📁'));
const binderIcon = b => iconHTML(b.icon);
const iconText = b => (b.icon && !isImageIcon(b.icon) ? b.icon : '📁');   // là où une image ne peut pas s'afficher
const rgbOf = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
/** Variables CSS d'un élément coloré (voir styles.css « .colored ») ; le voile reste lisible en thème clair comme sombre. */
const colorVars = c => (c ? `--bc:${c};--tint:rgba(${rgbOf(c)},.26)` : '');
const softColor = c => `rgba(${rgbOf(c)},.14)`;   // voile sur les zones de contenu d'un document coloré
const paleColor = c => '#' + rgbOf(c).map(v => Math.round(255 - (255 - v) * .28).toString(16).padStart(2, '0')).join('');   // fond de page
const isLightColor = c => { const [r, g, b] = rgbOf(c); return .299 * r + .587 * g + .114 * b > 165; };   // barre claire → texte sombre
const binderChip = (b, href) => `<${href ? `a href="${href}"` : 'span'} class="bname ${b.color ? 'colored' : ''}" style="${colorVars(b.color)}">${binderIcon(b)} ${esc(binderPath(b))}</${href ? 'a' : 'span'}>`;

/** Premier émoji (ou signe) d'un texte saisi. */
function oneIcon(text) {
  const t = text.trim();
  return Core.safeIcon(t && window.Intl && Intl.Segmenter ? [...new Intl.Segmenter().segment(t)][0].segment : t);
}
/** Image choisie sur l'appareil → petite vignette carrée (96 px, recadrée au centre) conservée avec le classeur. */
function imageIcon(file) {
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); ko(); };
    img.onload = () => {
      const w = img.naturalWidth, h = img.naturalHeight, side = Math.min(w, h), S = 96;
      const cv = document.createElement('canvas'); cv.width = cv.height = S;
      const g = cv.getContext('2d');
      if (side) g.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, S, S);
      URL.revokeObjectURL(url);
      let data = side ? cv.toDataURL('image/png') : '';
      if (data && !Core.safeIcon(data)) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); data = cv.toDataURL('image/jpeg', .85); }   // photo trop lourde en PNG
      Core.safeIcon(data) ? ok(data) : ko();
    };
    img.src = url;
  });
}
/** Fenêtre « Couleur et icône » d'un classeur, avec aperçu ; rien ne change avant « Valider ». */
function lookSheet(b) {
  let color = b.color || '', icon = b.icon || '';
  openSheet(`<h3>🎨 Couleur et icône</h3><div id="lk-view"></div>
    <div class="h2">Couleur</div><div class="swatches"><button type="button" class="swatch" data-c="" aria-label="Couleur d’origine" title="Couleur d’origine">∅</button>
      ${BINDER_COLORS.map(([name, c]) => `<button type="button" class="swatch" data-c="${c}" style="background:${c}" aria-label="${name}" title="${name}"></button>`).join('')}
      <label class="swatch swatch-free" title="Autre couleur">＋<input type="color" id="lk-color" value="${color || '#3d7edb'}" aria-label="Autre couleur"></label></div>
    <div class="h2">Icône</div><div class="icon-grid">${BINDER_ICONS.map(i => `<button type="button" data-i="${i}">${i}</button>`).join('')}</div>
    <input type="text" id="lk-emoji" placeholder="Autre émoji (clavier)…" autocomplete="off">
    <button type="button" id="lk-image" style="width:100%;margin-top:8px">🖼️ Choisir une image…</button><input type="file" id="lk-file" accept="image/*" hidden>
    <div class="row sheet-foot"><button type="button" class="grow" data-no>Annuler</button><button type="button" class="grow btn-gold" data-ok>Valider</button></div>`, c => {
    const paint = () => {
      $('#lk-view', c).innerHTML = `<div class="tile look-view ${color ? 'colored' : ''}" style="${colorVars(color)}"><span class="ti">${iconHTML(icon)}</span><strong>${esc(b.name)}</strong></div>`;
      $$('[data-c]', c).forEach(x => x.classList.toggle('on', x.dataset.c === color));
      const free = $('.swatch-free', c), own = !!color && !BINDER_COLORS.some(x => x[1] === color);
      free.classList.toggle('on', own); free.style.background = own ? color : '';
      $$('[data-i]', c).forEach(x => x.classList.toggle('on', x.dataset.i === (icon || '📁')));
    };
    $$('[data-c]', c).forEach(x => (x.onclick = () => { color = x.dataset.c; paint(); }));
    $('#lk-color', c).oninput = e => { color = Core.safeColor(e.target.value); paint(); };
    $$('[data-i]', c).forEach(x => (x.onclick = () => { icon = x.dataset.i; $('#lk-emoji', c).value = ''; paint(); }));
    $('#lk-emoji', c).oninput = e => { const v = oneIcon(e.target.value); if (v) { icon = v; paint(); } };
    $('#lk-image', c).onclick = () => $('#lk-file', c).click();
    $('#lk-file', c).onchange = e => {
      const file = e.target.files[0]; e.target.value = ''; if (!file) return;
      imageIcon(file).then(data => { icon = data; paint(); }).catch(() => toast('Image illisible.'));
    };
    $('[data-no]', c).onclick = closeSheet;
    $('[data-ok]', c).onclick = () => {
      if (color) b.color = color; else delete b.color;
      if (icon && icon !== '📁') b.icon = icon; else delete b.icon;
      touch(b); save(); closeSheet(); render();
    };
    paint();
  });
}

/* ---------- Arborescence ---------- */
const bindersMap = () => new Map(state.binders.map(b => [b.id, b]));
const parentOf = (b, map = bindersMap()) => Core.binderParent(map, b);
/** Tous les classeurs sous `root` ('' : tous), dans l'ordre de l'arborescence : [{ b, depth }]. */
function binderTree(root = '') {
  const map = bindersMap(), kids = new Map();
  liveBinders().forEach(b => { const p = parentOf(b, map); if (!kids.has(p)) kids.set(p, []); kids.get(p).push(b); });
  const out = [], walk = (id, depth) => (kids.get(id) || []).forEach(b => { out.push({ b, depth }); walk(b.id, depth + 1); });
  walk(root, 0);
  return out;
}
const childrenOf = id => binderTree(id).filter(x => !x.depth).map(x => x.b);
const subtreeIds = id => [id, ...binderTree(id).map(x => x.b.id)];
/** Le classeur et tous ceux qui le contiennent, du plus haut au plus bas. */
function lineage(b) {
  const map = bindersMap(), out = [b];
  for (let p = parentOf(b, map); p; p = parentOf(out[0], map)) out.unshift(map.get(p));
  return out;
}
const binderPath = b => lineage(b).map(x => x.name).join(' › ');

const bindersOf = n => liveBinders().filter(b => (n.binders || []).includes(b.id)).sort((a, b) => binderPath(a).localeCompare(binderPath(b), 'fr'));
/** Couleur d'un classeur ; un sous-classeur sans couleur prend celle du classeur qui le contient. */
const binderColor = b => lineage(b).reverse().map(x => x.color).find(Boolean) || '';
/** Couleur d'un document ('' : aucune) : celle du classeur par lequel on le regarde (from), sinon de son premier classeur coloré. */
function docColor(n, from = '') {
  const all = bindersOf(n), seen = from && binderById(from) ? new Set(subtreeIds(from)) : null;
  const first = seen ? all.filter(b => seen.has(b.id)) : [];
  return [...first, ...all].map(binderColor).find(Boolean) || '';
}
/** Notes rangées directement dans un classeur (ou non classées). */
const notesOfBinder = id => liveNotes().filter(n => (id === UNFILED ? !bindersOf(n).length : (n.binders || []).includes(id)));
/** Notes d'un classeur et de ses sous-classeurs, chacune une seule fois. */
function notesUnder(id) {
  if (id === UNFILED) return notesOfBinder(id);
  const ids = new Set(subtreeIds(id));
  return liveNotes().filter(n => (n.binders || []).some(x => ids.has(x)));
}
/** Classeurs à joindre à l'export d'une sélection : ceux des notes et ceux qui les contiennent. */
function exportBinders(notes) {
  const keep = new Map();
  notes.forEach(n => bindersOf(n).forEach(b => lineage(b).forEach(x => keep.set(x.id, x))));
  return [...keep.values()].map(b => { const c = { ...b }, p = parentOf(b); if (p) c.parent = p; else delete c.parent; return c; });
}

/** Adresse d'une note ; ouverte depuis un classeur, la flèche de retour y ramène. */
const noteHref = (id, binder) => (binder ? `#/classeur/${binder}/note/${id}` : '#/note/' + id);
/** Classeur dans lequel on se trouve ('' ailleurs et dans « Non classé ») : ce qu'on y crée y est rangé. */
function currentBinder() {
  const r = parseRoute(), id = r.name === 'classeur' ? r.id : r.name === 'note' ? r.binder : '';
  return binderById(id) ? id : '';
}

/* ---------- Affichage par classeur (pages « Mémos » et « Liste ») ---------- */
const pageFilter = { divers: '' };   // '' : tous · UNFILED · identifiant d'un classeur
/** Classeur affiché sur la page en cours ('' ailleurs) : ce qu'on y crée y est proposé. */
function filterBinder() { const r = parseRoute(), id = r.name === 'type' ? pageFilter[r.type] : ''; return binderById(id) ? id : ''; }
const presetBinder = () => currentBinder() || filterBinder();
/** La note est-elle à montrer pour ce choix ? Un classeur inclut ses sous-classeurs. */
function inBinder(n, id) {
  if (!id) return true;
  if (id === UNFILED) return !bindersOf(n).length;
  const ids = new Set(subtreeIds(id));
  return (n.binders || []).some(x => ids.has(x));
}
function binderFilterHTML(key) {
  if (pageFilter[key] && !binderExists(pageFilter[key])) pageFilter[key] = '';
  const id = pageFilter[key], b = binderById(id);
  const icon = b ? binderIcon(b) : id === UNFILED ? '📄' : FAN_ICON, label = b ? esc(b.name) : id === UNFILED ? 'Non classé' : 'Classeur';
  return `<button type="button" class="${id ? 'on' : ''} ${b && b.color ? 'colored' : ''}" id="bf-pick" style="${colorVars(b && b.color)}" title="Afficher par classeur"><span class="nf-ic">${icon}</span><span class="nf-txt">${label}</span></button>`;
}
function bindBinderFilter(app, key, notes) {
  const choose = id => { pageFilter[key] = id; closeSheet(); render(); };
  const pick = $('#bf-pick', app); if (!pick) return;
  pick.onclick = () => {
    const option = (id, icon, name, depth = 0, color = '') => `<button type="button" class="fopt ${color ? 'colored' : ''}" data-f="${id}" style="padding-left:${12 + depth * 18}px;${colorVars(color)}">
      <span>${icon}</span><span class="grow">${esc(name)}</span><span class="meta">${notes.filter(n => inBinder(n, id)).length}</span>${id === pageFilter[key] ? '<b>✓</b>' : ''}</button>`;
    openSheet(`<h3>Afficher par classeur</h3><div class="btn-list">${option('', FAN_ICON, 'Tous les classeurs')}
      ${binderTree().map(({ b, depth }) => option(b.id, binderIcon(b), b.name, depth, b.color)).join('')}${option(UNFILED, '📄', 'Non classé')}</div>`, c =>
      $$('[data-f]', c).forEach(btn => (btn.onclick = () => choose(btn.dataset.f))), { center: true });
  };
}

/** Ajoute (on = true) ou retire une note d'un classeur. Renvoie true si quelque chose a changé. */
function fileNote(n, binderId, on) {
  const cur = n.binders || [];
  if (cur.includes(binderId) === on) return false;
  const next = on ? [...cur, binderId] : cur.filter(x => x !== binderId);
  if (next.length) n.binders = next; else delete n.binders;
  touch(n); return true;
}

/** Étiquettes des classeurs d'une note, sous son titre. except : classeur déjà affiché par la page. */
function binderLabels(n, except = '') {
  if (!liveBinders().length || except === UNFILED) return '';
  const all = bindersOf(n);
  if (!all.length) return '<span class="bnames"><span class="bname none">Non classée</span></span>';
  const others = all.filter(b => b.id !== except);
  return others.length ? `<span class="bnames">${others.map(b => binderChip(b)).join('')}</span>` : '';
}
/** Cases « Classeurs » des fenêtres de création. */
function binderChecks(selected = '') {
  const t = binderTree();
  return t.length ? `<fieldset class="bpick"><legend>Classeurs (facultatif)</legend>${t.map(({ b }) => `<label class="bcheck ${b.color ? 'colored' : ''}" style="${colorVars(b.color)}"><input type="checkbox" name="b" value="${b.id}" ${b.id === selected ? 'checked' : ''}><span>${binderIcon(b)} ${esc(binderPath(b))}</span></label>`).join('')}</fieldset>` : '';
}
/** Liste déroulante « Placer dans » d'un nouveau classeur. */
function binderSelect(selected = '') {
  const t = binderTree();
  return t.length ? `<label class="place">Placer dans<select name="p"><option value="">Au premier niveau</option>${t.map(({ b }) => `<option value="${b.id}" ${b.id === selected ? 'selected' : ''}>${esc(binderPath(b))}</option>`).join('')}</select></label>` : '';
}

/* ---------- Créer, renommer, déplacer, supprimer ---------- */
const nameTaken = (name, parent, self) => childrenOf(parent).some(b => b !== self && norm(b.name) === norm(name));
function newBinder(name, parent = '') {
  name = name.trim().slice(0, 80);
  if (!name) { toast('Donne un nom au classeur.'); return null; }
  if (nameTaken(name, parent)) { toast('Un classeur porte déjà ce nom à cet endroit.'); return null; }
  const b = touch({ id: uid(), name, ...(parent ? { parent } : {}) });
  state.binders.push(b); save(); return b;
}
function createBinderFlow(parent = currentBinder()) {
  promptSheet('Nouveau classeur', { label: 'Nom du classeur', okLabel: 'Créer', extra: binderSelect(parent) }, (v, fields) => {
    const b = newBinder(v, fields.get('p') || ''); if (b) nav('#/classeur/' + b.id);
  });
}
const renameBinder = b => promptSheet('Renommer le classeur', { label: 'Nom', value: b.name, okLabel: 'Renommer' }, v => {
  v = v.trim().slice(0, 80); if (!v || v === b.name) return;
  if (nameTaken(v, parentOf(b), b)) return toast('Un classeur porte déjà ce nom à cet endroit.');
  b.name = v; touch(b); save(); render();
});
function moveBinder(b) {
  const banned = new Set(subtreeIds(b.id)), cur = parentOf(b);   // un classeur ne peut pas aller dans lui-même
  const places = [['', FAN_ICON, 'Au premier niveau', 0], ...binderTree().filter(x => !banned.has(x.b.id)).map(x => [x.b.id, binderIcon(x.b), x.b.name, x.depth + 1])];
  openSheet(`<h3>Déplacer « ${esc(b.name)} »</h3><div class="btn-list">${places.map(([id, icon, name, d]) => `<button data-to="${id}" style="text-align:left;padding-left:${12 + d * 18}px">${icon} ${esc(name)}${id === cur ? ' ✓' : ''}</button>`).join('')}</div>`, c =>
    $$('[data-to]', c).forEach(btn => (btn.onclick = () => {
      const to = btn.dataset.to;
      if (to === cur) return closeSheet();
      if (nameTaken(b.name, to, b)) return toast('Un classeur porte déjà ce nom à cet endroit.');
      closeSheet();
      withUndo('Classeur déplacé', () => { if (to) b.parent = to; else delete b.parent; touch(b); });
      render();
    })));
}
function deleteBinder(b) {
  const up = parentOf(b);
  confirmSheet(`Supprimer le classeur « ${b.name} » ? Ses notes ne sont pas supprimées${childrenOf(b.id).length ? ' ; ses sous-classeurs remontent d’un niveau' : ''}.`, 'Supprimer', () => {
    withUndo('Classeur supprimé', () => kill(b)); nav(up ? '#/classeur/' + up : '#/classeurs');
  });
}

/* ---------- Ranger ---------- */
/** Choisir les classeurs d'une ou plusieurs notes. Case en tiret : certaines seulement y sont (inchangé si on n'y touche pas). */
function fileSheet(notes, after) {
  const choice = new Map();   // classeur → coché / décoché, pour ceux qu'on a touchés
  const initial = id => { const k = notes.filter(n => (n.binders || []).includes(id)).length; return !k ? false : k === notes.length ? true : null; };
  const draw = (place = '') => {
    const t = binderTree();
    openSheet(`<h3>📁 ${notes.length > 1 ? `Classer ${notes.length} éléments` : `Classeurs de « ${esc(noteTitle(notes[0]))} »`}</h3>
      ${t.length ? `<div class="pick-list">${t.map(({ b, depth }) => `<label class="pick ${b.color ? 'colored' : ''}" style="padding-left:${8 + depth * 22}px;${colorVars(b.color)}"><input type="checkbox" data-b="${b.id}"><span class="grow">${binderIcon(b)} ${esc(b.name)}</span></label>`).join('')}</div>` : '<p class="empty small">Aucun classeur pour l’instant.</p>'}
      <form class="form" data-new><div class="row"><input name="v" class="grow" placeholder="Nouveau classeur…" autocomplete="off"><button type="submit" aria-label="Ajouter ce classeur">＋</button></div>${binderSelect(place)}</form>
      <div class="row" style="margin-top:12px"><button class="grow" data-no>Annuler</button><button class="grow btn-gold" data-ok>Valider</button></div>`, c => {
      $$('[data-b]', c).forEach(cb => {
        const v = choice.has(cb.dataset.b) ? choice.get(cb.dataset.b) : initial(cb.dataset.b);
        cb.checked = v === true; cb.indeterminate = v === null;
        cb.onchange = () => choice.set(cb.dataset.b, cb.checked);
      });
      const form = $('[data-new]', c), field = $('input', form), where = () => (form.elements.p ? form.elements.p.value : '');
      const add = () => { const b = newBinder(field.value, where()); if (b) choice.set(b.id, true); return b; };
      form.onsubmit = e => { e.preventDefault(); const p = where(); if (add()) draw(p); };
      $('[data-no]', c).onclick = closeSheet;
      $('[data-ok]', c).onclick = () => {
        if (field.value.trim() && !add()) return;   // nom tapé sans toucher ＋ : le classeur est créé quand même
        notes.forEach(n => choice.forEach((on, id) => fileNote(n, id, on)));
        save(); closeSheet(); after && after();
      };
    });
  };
  draw();
}
/** Depuis un classeur : cocher les notes qui doivent s'y trouver. */
function pickNotesSheet(b) {
  const notes = liveNotes().sort((x, y) => noteTitle(x).localeCompare(noteTitle(y), 'fr'));
  if (!notes.length) return toast('Aucune note à ranger pour l’instant.');
  openSheet(`<h3>Notes du classeur « ${esc(b.name)} »</h3><input type="search" id="pk-q" placeholder="Rechercher…" autocomplete="off">
    <div class="pick-list">${notes.map(n => `<label class="pick ${isEph(n) ? 'eph' : ''} ${docColor(n) ? 'bcol' : ''}" style="${colorVars(docColor(n))}" data-id="${n.id}"><input type="checkbox" ${(n.binders || []).includes(b.id) ? 'checked' : ''}><span>${isEph(n) ? ephGlass : noteIcon(n)}</span><span class="grow nm">${esc(noteTitle(n))}</span>${lockBadge(n)}</label>`).join('')}</div>
    <div class="row" style="margin-top:12px"><button class="grow" data-no>Annuler</button><button class="grow btn-gold" data-ok>Valider</button></div>`, c => {
    $('#pk-q', c).oninput = e => {
      const words = norm(e.target.value).split(/\s+/).filter(Boolean);
      $$('[data-id]', c).forEach(el => (el.hidden = !words.every(w => norm(el.textContent).includes(w))));
    };
    $('[data-no]', c).onclick = closeSheet;
    $('[data-ok]', c).onclick = () => {
      $$('[data-id]', c).forEach(el => fileNote(noteById(el.dataset.id), b.id, $('input', el).checked));
      save(); closeSheet(); render();
    };
  });
}

/* ---------- Onglet Classeurs ---------- */
const plural = (k, word) => `${k} ${word}${k > 1 ? 's' : ''}`;
/** Tuile d'un classeur ; sans argument : « Non classé ». */
function binderTile(b) {
  const id = b ? b.id : UNFILED, subs = b ? childrenOf(id).length : 0;
  return `<a class="tile ${!b ? 'tile-unfiled' : b.color ? 'colored' : ''}" style="${colorVars(b && b.color)}" href="#/classeur/${id}"><span class="ti">${b ? binderIcon(b) : '📄'}</span><strong>${esc(b ? b.name : 'Non classé')}</strong>
    <span class="meta">${plural(notesUnder(id).length, 'élément')}${subs ? ' · ' + plural(subs, 'sous-classeur') : ''}</span></a>`;
}
const newTile = (label, cls = '') => `<button type="button" class="tile tile-new ${cls}" id="b-new"><span class="ti">＋</span><strong>${label}</strong></button>`;

VIEWS.classeurs = app => {
  const roots = childrenOf('');
  app.innerHTML = `<div class="tiles">${roots.map(binderTile).join('')}${binderTile()}
    ${newTile('Créer un classeur')}</div>
    ${roots.length ? '' : '<p class="empty">Aucun classeur pour l’instant.<br>Crée le premier pour y ranger tes notes et mémos.</p>'}`;
  $('#b-new', app).onclick = () => createBinderFlow('');
};

/* ---------- Page d'un classeur (ou « Non classé ») ---------- */
let bdQ = '', bdLast = '';
VIEWS.classeur = (app, r) => {
  const unfiled = r.id === UNFILED, b = binderById(r.id);
  if (!unfiled && !b) return nav('#/classeurs');
  if (bdLast !== r.id) { bdLast = r.id; bdQ = ''; }
  const notes = notesOfBinder(r.id).sort((x, y) => (y.fav - x.fav) || noteTitle(x).localeCompare(noteTitle(y), 'fr'));
  const subs = unfiled ? [] : childrenOf(b.id);
  if (unfiled) setTitle('NON CLASSÉ');
  else {
    const up = binderById(parentOf(b));
    setNoteTitle({ icon: binderIcon(b), name: b.name, sub: up ? 'Dans ' + binderPath(up) : 'Classeur', onEdit: () => renameBinder(b) });
    setActions([
      { icon: '🎨', label: 'Couleur et icône', fn: () => lookSheet(b) },
      { icon: FAN_ICON, label: 'Nouveau sous-classeur', fn: () => createBinderFlow(b.id) },
      { icon: '📂', label: 'Déplacer', fn: () => moveBinder(b) },
      { icon: '☑', label: 'Choisir des notes', fn: () => pickNotesSheet(b) },
      { icon: '📄', label: 'PDF', fn: () => printKeys(notesUnder(b.id).map(n => 'n:' + n.id)) },
      { icon: '🗑', label: 'Supprimer le classeur', fn: () => deleteBinder(b), cls: 'danger' },
    ]);
  }
  const empty = unfiled ? 'Tout est classé.' : subs.length ? 'Aucune note directement dans ce classeur.' : 'Ce classeur est vide.<br>Crée une note ici, ou choisis des notes existantes.';
  app.innerHTML = `<div class="row binder-acts"><button class="btn-gold grow" id="b-add">${unfiled ? '＋ Créer' : '＋ Créer ici'}</button>
      ${unfiled ? '' : '<button class="grow" id="b-pick">☑ Choisir des notes</button><button id="b-look" aria-label="Couleur et icône" title="Couleur et icône">🎨</button>'}</div>
    ${unfiled ? '' : `<div class="tiles">${subs.map(binderTile).join('')}${newTile('Nouveau sous-classeur', 'tile-sub')}</div>`}
    ${notes.length ? searchHTML('b-q', 'Rechercher…', bdQ) : ''}
    <div id="b-list">${notes.length ? notes.map(n => `<div class="cl-li" data-id="${n.id}">${noteRow(n, [noteMeta(n), keepShort(n)].filter(Boolean).join(' · '), 'grow s-memos', { href: noteHref(n.id, r.id), under: binderLabels(n, r.id), from: r.id })}
      <button type="button" class="file-btn" data-file aria-label="Classer" title="Classer">📁</button></div>`).join('')
      : `<p class="empty">${empty}</p>`}</div>`;
  const search = () => {
    const words = norm(bdQ).split(/\s+/).filter(Boolean);
    $$('#b-list .cl-li', app).forEach(el => { const n = noteById(el.dataset.id); el.hidden = !words.every(w => norm(noteTitle(n) + ' ' + noteText(n)).includes(w)); });
  };
  const q = $('#b-q', app); if (q) { q.oninput = debounce(e => { bdQ = e.target.value; search(); }, 120); search(); }
  $('#b-add', app).onclick = quickAddSheet;
  const pick = $('#b-pick', app); if (pick) pick.onclick = () => pickNotesSheet(b);
  const look = $('#b-look', app); if (look) look.onclick = () => lookSheet(b);
  const sub = $('#b-new', app); if (sub) sub.onclick = () => createBinderFlow(b.id);
  $$('[data-file]', app).forEach(btn => (btn.onclick = () => fileSheet([noteById(btn.closest('[data-id]').dataset.id)], render)));
};
