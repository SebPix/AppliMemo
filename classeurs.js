/* Classeurs : des dossiers que tu définis pour ranger notes et mémos. Un classeur peut en contenir d'autres.
 * Une note peut appartenir à plusieurs classeurs ; sans classeur, elle est « non classée ».
 * Données : state.binders = [{ id, name, parent, color, icon }] ; l'appartenance est portée par la note (n.binders = [id, …]).
 * Supprimer un classeur ne supprime ni ses notes ni ses sous-classeurs (ils remontent d'un niveau). */
'use strict';

const UNFILED = 'aucun';   // identifiant de page de « Non classé »
const liveBinders = () => live(state.binders).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
const binderById = id => live(state.binders).find(b => b.id === id);
const TAGBOX = 'diese';    // identifiant de page du classeur intelligent « Classeur de # » (virtuel : il n'existe pas dans state.binders)
const CLASSED = 'classes';   // choix « Tous les classés » du filtre par classeur : toute note rangée dans au moins un classeur
const VOCBOX = 'vocaux';     // « Vocaux » : vrai classeur (identifiant fixe, créé au démarrage) dont la page montre tous les vocaux, filtrables par #
const binderExists = id => id === UNFILED || id === TAGBOX || id === CLASSED || !!binderById(id);
/** Crée le classeur « Vocaux » s'il n'a jamais existé (supprimé par l'utilisateur : il n'est pas recréé). Même identifiant sur tous les appareils. */
function ensureVocBinder() {
  if (state.binders.some(b => b.id === VOCBOX)) return false;
  state.binders.push(touch({ id: VOCBOX, name: 'Vocaux', icon: '🎙️' })); save(); return true;
}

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

/** Fenêtre « Couleur » d'une note : par défaut celle de son classeur (ou aucune) ; on peut en choisir une autre, pour toute note. Rien ne change avant « Valider ». */
function noteColorSheet(n, from = '') {
  let color = n.color || '';
  const inherited = docColor({ ...n, color: '' }, from), none = bindersOf(n).length ? 'Couleur du classeur' : 'Aucune couleur';
  openSheet(`<h3>🎨 Couleur de la note</h3><div id="nc-view"></div>
    <div class="swatches"><button type="button" class="swatch" data-c="" aria-label="${none}" title="${none}">∅</button>
      ${BINDER_COLORS.map(([name, c]) => `<button type="button" class="swatch" data-c="${c}" style="background:${c}" aria-label="${name}" title="${name}"></button>`).join('')}
      <label class="swatch swatch-free" title="Autre couleur">＋<input type="color" id="nc-color" value="${color || inherited || '#3d7edb'}" aria-label="Autre couleur"></label></div>
    <p class="meta">∅ : ${none.toLowerCase()}.</p>
    <div class="row sheet-foot"><button type="button" class="grow" data-no>Annuler</button><button type="button" class="grow btn-gold" data-ok>Valider</button></div>`, c => {
    const paint = () => {
      const shown = color || inherited;
      $('#nc-view', c).innerHTML = `<div class="tile look-view ${shown ? 'colored' : ''}" style="${colorVars(shown)}"><span class="ti">${isEph(n) ? ephGlass : noteIcon(n)}</span><strong>${esc(noteTitle(n))}</strong></div>`;
      $$('[data-c]', c).forEach(x => x.classList.toggle('on', x.dataset.c === color));
      const free = $('.swatch-free', c), own = !!color && !BINDER_COLORS.some(x => x[1] === color);
      free.classList.toggle('on', own); free.style.background = own ? color : '';
    };
    $$('[data-c]', c).forEach(x => (x.onclick = () => { color = x.dataset.c; paint(); }));
    $('#nc-color', c).oninput = e => { color = Core.safeColor(e.target.value); paint(); };
    $('[data-no]', c).onclick = closeSheet;
    $('[data-ok]', c).onclick = () => {
      if (color) n.color = color; else delete n.color;
      n.colorAt = Date.now();   // la couleur se synchronise à part du reste de la note (voir sync-core.js)
      touch(n); save(); closeSheet(); render();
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
/** Couleur d'un document ('' : aucune) : la sienne si elle en a une (n.color), sinon celle du classeur par lequel on le regarde (from), sinon de son premier classeur coloré. */
function docColor(n, from = '') {
  if (n.color) return n.color;   // couleur choisie pour cette note : elle passe avant celle des classeurs
  const all = bindersOf(n), seen = from && binderById(from) ? new Set(subtreeIds(from)) : null;
  const first = seen ? all.filter(b => seen.has(b.id)) : [];
  return [...first, ...all].map(binderColor).find(Boolean) || '';
}
/** Notes rangées directement dans un classeur (ou non classées). */
const notesOfBinder = id => activeNotes().filter(n => (id === UNFILED ? !bindersOf(n).length : (n.binders || []).includes(id)));
/** Clés des # d'une note (titre et texte), comme dans la Bibliothèque. */
const tagKeysOf = n => Core.extractTags(noteTitle(n) + '\n' + noteText(n)).map(t => t.key);
/** Notes du classeur intelligent « Classeur de # » : toutes celles qui portent au moins un #. */
const notesWithTags = () => activeNotes().filter(n => tagKeysOf(n).length);
/** Notes d'un classeur et de ses sous-classeurs, chacune une seule fois. */
function notesUnder(id) {
  if (id === UNFILED) return notesOfBinder(id);
  if (id === TAGBOX) return notesWithTags();
  if (id === VOCBOX) { const ids = new Set(subtreeIds(id)); return activeNotes().filter(n => n.type === 'voice' || (n.binders || []).some(x => ids.has(x))); }   // tous les vocaux + ce qu'on y a rangé
  const ids = new Set(subtreeIds(id));
  return activeNotes().filter(n => (n.binders || []).some(x => ids.has(x)));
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
const pageFilter = { divers: '', voice: '', vocbox: '' };   // '' : tous · UNFILED · identifiant d'un classeur
/** Classeur affiché sur la page en cours ('' ailleurs) : ce qu'on y crée y est proposé. */
function filterBinder() { const r = parseRoute(), id = r.name === 'type' ? pageFilter[r.type] : ''; return binderById(id) ? id : ''; }
const presetBinder = () => currentBinder() || filterBinder();
/** La note est-elle à montrer pour ce choix ? Un classeur inclut ses sous-classeurs. */
function inBinder(n, id) {
  if (!id) return true;
  if (id === UNFILED) return !bindersOf(n).length;
  if (id === VOCBOX && n.type === 'voice') return true;
  if (id === CLASSED) return bindersOf(n).length > 0;
  const ids = new Set(subtreeIds(id));
  return (n.binders || []).some(x => ids.has(x));
}
function binderFilterHTML(key) {
  if (pageFilter[key] && !binderExists(pageFilter[key])) pageFilter[key] = '';
  const id = pageFilter[key], b = binderById(id);
  const icon = b ? binderIcon(b) : id === UNFILED ? '📄' : FAN_ICON, label = b ? esc(b.name) : id === UNFILED ? 'Non classé' : id === CLASSED ? 'Tous les classés' : 'Classeur';
  return `<button type="button" class="${id ? 'on' : ''} ${b && b.color ? 'colored' : ''}" id="bf-pick" style="${colorVars(b && b.color)}" title="Afficher par classeur"><span class="nf-ic">${icon}</span><span class="nf-txt">${label}</span></button>`;
}
const filterOpen = new Set();   // classeurs déployés dans la fenêtre « Afficher par classeur » (vide à chaque ouverture : tout est replié)
function bindBinderFilter(app, key, notes) {
  const choose = id => { pageFilter[key] = id; closeSheet(); render(); };
  const pick = $('#bf-pick', app); if (!pick) return;
  const draw = () => {
    const kids = new Map(), tree = binderTree();
    tree.forEach(({ b }) => { const p = parentOf(b); if (!kids.has(p)) kids.set(p, []); kids.get(p).push(b); });
    const count = id => notes.filter(n => inBinder(n, id)).length;
    const option = (id, icon, name, color = '') => `<button type="button" class="fopt grow ${color ? 'colored' : ''}" data-f="${id}" style="${colorVars(color)}">
      <span>${icon}</span><span class="grow">${esc(name)}</span><span class="meta">${count(id)}</span>${id === pageFilter[key] ? '<b>✓</b>' : ''}</button>`;
    const branch = (parent, depth) => (kids.get(parent) || []).map(b => {
      const sub = kids.has(b.id), open = filterOpen.has(b.id);
      return `<div class="fopt-row" style="padding-left:${depth * 20}px">${sub
        ? `<button type="button" class="fopt-tgl" data-t="${b.id}" aria-expanded="${open}" aria-label="${open ? 'Replier' : 'Déployer'} ${esc(b.name)}">${open ? '▾' : '▸'}</button>` : '<span class="fopt-tgl"></span>'}${option(b.id, binderIcon(b), b.name, b.color)}</div>${sub && open ? branch(b.id, depth + 1) : ''}`;
    }).join('');
    openSheet(`<h3>Afficher par classeur</h3><div class="btn-list">${option('', FAN_ICON, 'Tous les classeurs')}${option(CLASSED, '🗂️', 'Tous les classés')}
      ${branch('', 0)}${option(UNFILED, '📄', 'Non classé')}</div>`, c => {
      $$('[data-f]', c).forEach(btn => (btn.onclick = () => choose(btn.dataset.f)));
      $$('[data-t]', c).forEach(btn => (btn.onclick = () => { const id = btn.dataset.t; if (filterOpen.has(id)) filterOpen.delete(id); else filterOpen.add(id); draw(); }));
    });
  };
  pick.onclick = () => {
    filterOpen.clear();
    const cur = binderById(pageFilter[key]);
    if (cur) lineage(cur).slice(0, -1).forEach(x => filterOpen.add(x.id));   // le choix actuel reste visible
    draw();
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
  const notes = activeNotes().sort((x, y) => noteTitle(x).localeCompare(noteTitle(y), 'fr'));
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
/** Tuile d'un classeur ; sans argument : « Non classé ». On peut y déposer (et, pour un classeur, le prendre) : voir glisser.js. */
function binderTile(b) {
  const id = b ? b.id : UNFILED, subs = b ? childrenOf(id).length : 0;
  return `<a class="tile ${!b ? 'tile-unfiled' : b.color ? 'colored' : ''} ${b && b.id === VOCBOX ? 'tile-smart' : ''}" style="${colorVars(b && b.color)}" href="#/classeur/${id}" data-drop="${id}" ${b ? `data-drag-b="${id}"` : ''}><span class="ti">${b ? binderIcon(b) : '📄'}</span><strong>${esc(b ? b.name : 'Non classé')}</strong>
    <span class="meta">${plural(notesUnder(id).length, 'élément')}${subs ? ' · ' + plural(subs, 'sous-classeur') : ''}</span></a>`;
}
/* Mode « Liste » : les dossiers et leur contenu en retrait ; on les replie avec leur flèche. */
const treeShut = new Set();
const byFav = (x, y) => (y.fav - x.fav) || noteTitle(x).localeCompare(noteTitle(y), 'fr');
/** Fichiers à montrer sous un dossier : les siens (dossier « Vocaux » : aussi les vocaux rangés nulle part ailleurs dessous). */
function folderNotes(id) {
  if (id !== VOCBOX) return notesOfBinder(id);
  const sub = new Set(subtreeIds(id).slice(1));
  return notesUnder(id).filter(n => !(n.binders || []).some(x => sub.has(x)));
}
/** Une branche : en-tête du dossier puis son contenu (entry(n, id) : la ligne d'un fichier). */
function treeNode({ id, icon, name, color = '', drag = false, count, inside }) {
  const shut = treeShut.has(id);
  return `<div class="tnode ${shut ? 'shut' : ''}"><div class="thead ${color ? 'colored' : ''}" style="${colorVars(color)}" data-drop="${id}" ${drag ? `data-drag-b="${id}"` : ''}>
      <button type="button" class="ttgl" data-tgl="${id}" aria-expanded="${!shut}" aria-label="Déplier ou replier ${esc(name)}">${shut ? '▸' : '▾'}</button>
      <a href="#/classeur/${id}"><span class="ti">${icon}</span> ${esc(name)}</a><span class="meta">${count}</span></div>
    <div class="tkids">${inside}</div></div>`;
}
function treeHTML(parent, entry, list = folderNotes) {
  return childrenOf(parent).map(b => {
    const notes = list(b.id).sort(byFav), inside = treeHTML(b.id, entry, list) + notes.map(n => entry(n, b.id)).join('');
    return treeNode({ id: b.id, icon: binderIcon(b), name: b.name, color: b.color, drag: true, count: notesUnder(b.id).length, inside: inside || '<p class="empty small">Vide.</p>' });
  }).join('');
}
function bindTree(app) {
  $$('[data-tgl]', app).forEach(t => (t.onclick = () => {
    const id = t.dataset.tgl, shut = !treeShut.has(id);
    if (shut) treeShut.add(id); else treeShut.delete(id);
    t.closest('.tnode').classList.toggle('shut', shut); t.textContent = shut ? '▸' : '▾'; t.setAttribute('aria-expanded', String(!shut));
  }));
}
/** La ligne (ou la tuile) d'un fichier vu depuis le dossier `from`. */
function fileEntry(n, from, view, href = noteHref(n.id, from)) {
  const item = COLS[view] ? noteTile(n, { href, from })
    : noteRow(n, [noteMeta(n), keepShort(n)].filter(Boolean).join(' · '), 'grow s-memos', { href, under: binderLabels(n, from), from });
  return `<div class="cl-li" data-id="${n.id}" data-from="${from}">${item}</div>`;
}
/** Tuile du classeur intelligent « Classeur de # ». */
const tagboxTile = () => `<a class="tile tile-smart" href="#/classeur/${TAGBOX}"><span class="ti">#️⃣</span><strong>Classeur de #</strong>
    <span class="meta">${plural(notesWithTags().length, 'élément')} · intelligent</span></a>`;
const newTile = label => `<button type="button" class="tile tile-new" id="b-new"><span class="ti">＋</span><strong>${label}</strong></button>`;

VIEWS.classeurs = app => {
  const roots = childrenOf(''), view = binderView();
  let body;
  if (view === 'list') {
    const loose = notesOfBinder(UNFILED).sort(byFav);
    body = `<div class="tree-list">${treeHTML('', (n, id) => fileEntry(n, id, view))}
      ${treeNode({ id: UNFILED, icon: '📄', name: 'Non classé', count: loose.length, inside: loose.map(n => fileEntry(n, UNFILED, view)).join('') || '<p class="empty small">Vide.</p>' })}</div>
      <div class="tiles">${tagboxTile()}${newTile('Créer un classeur')}</div>`;
  } else {
    body = `<div class="tiles ${COLS[view] ? 'cols-' + COLS[view] : ''}">${roots.map(binderTile).join('')}${tagboxTile()}${binderTile()}
      ${newTile('Créer un classeur')}</div>`;
  }
  app.innerHTML = `${body}
    ${roots.some(b => b.id !== VOCBOX) ? '' : '<p class="empty">Aucun classeur pour l’instant.<br>Crée le premier pour y ranger tes notes et mémos.</p>'}`;
  $('#b-new', app).onclick = () => createBinderFlow('');
  bindTree(app);
};

/* ---------- Page d'un classeur (ou « Non classé ») ---------- */
let bdQ = '', bdLast = '';
const tgSels = { [TAGBOX]: new Set() };   // # cochés dans « Classeur de # » (clés)
/** Page du classeur intelligent « Classeur de # » : bandeau des # existants (cliquables pour filtrer) puis les documents. */
function tagboxView(app, box = TAGBOX) {
  const tgSel = tgSels[box];
  setTitle('CLASSEUR DE #');
  if (bdLast !== box) { bdLast = box; bdQ = ''; }
  const notes = notesWithTags().sort((x, y) => (y.fav - x.fav) || noteTitle(x).localeCompare(noteTitle(y), 'fr'));
  const keys = new Map(notes.map(n => [n.id, tagKeysOf(n)])), tags = new Map();
  notes.forEach(n => Core.extractTags(noteTitle(n) + '\n' + noteText(n)).forEach(t => {
    const x = tags.get(t.key) || tags.set(t.key, { key: t.key, label: t.label, count: 0 }).get(t.key);
    x.count++;
  }));
  [...tgSel].forEach(k => { if (!tags.has(k)) tgSel.delete(k); });   // un # qui n'existe plus est décoché
  const list = [...tags.values()].sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  app.innerHTML = `<div class="tagbar" role="group" aria-label="Filtrer par #">${list.length ? `<button type="button" class="tgchip all ${tgSel.size ? '' : 'on'}" data-all>Tous</button>` : ''}${list.map(t =>
      `<button type="button" class="tgchip ${tgSel.has(t.key) ? 'on' : ''}" data-k="${esc(t.key)}" aria-pressed="${tgSel.has(t.key)}">#${esc(t.label)} <span class="meta">${t.count}</span></button>`).join('')}</div>
    <div class="meta" id="tg-count" style="margin:2px 4px 6px"></div>
    ${notes.length ? searchHTML('b-q', 'Rechercher…', bdQ) : ''}
    <div id="b-list" class="${COLS[binderView()] ? 'tiles cols-' + COLS[binderView()] : ''}">${notes.length ? notes.map(n => fileEntry(n, box, binderView())).join('')
      : '<p class="empty">Aucun document ne contient de #.<br>Écris par exemple #idée dans une note : elle apparaîtra ici.</p>'}</div>`;
  const apply = () => {
    const words = norm(bdQ).split(/\s+/).filter(Boolean);
    let shown = 0;
    $$('#b-list .cl-li', app).forEach(el => {
      const n = noteById(el.dataset.id), ks = keys.get(el.dataset.id);
      el.hidden = !([...tgSel].every(k => ks.includes(k)) && words.every(w => norm(noteTitle(n) + ' ' + noteText(n)).includes(w)));
      if (!el.hidden) shown++;
    });
    $$('.tgchip', app).forEach(c => { const on = c.dataset.all !== undefined ? !tgSel.size : tgSel.has(c.dataset.k); c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
    $('#tg-count', app).textContent = notes.length ? (tgSel.size ? `${plural(shown, 'élément')} avec ${[...tgSel].map(k => '#' + tags.get(k).label).join(' + ')}` : plural(shown, 'élément')) : '';
  };
  $$('.tgchip', app).forEach(c => (c.onclick = () => {
    if (c.dataset.all !== undefined) tgSel.clear(); else if (tgSel.has(c.dataset.k)) tgSel.delete(c.dataset.k); else tgSel.add(c.dataset.k);
    apply();
  }));
  const q = $('#b-q', app); if (q) q.oninput = debounce(e => { bdQ = e.target.value; apply(); }, 120);
  apply();
}
VIEWS.classeur = (app, r) => {
  if (r.id === TAGBOX) return tagboxView(app, r.id);
  if (r.id === VOCBOX && binderById(VOCBOX)) return notesPage(app, 'voice', { key: 'vocbox', binder: VOCBOX });   // mêmes boutons que « Mémos vocaux », plus les sous-classeurs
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
      { icon: FAN_ICON, label: 'Nouveau sous-dossier', fn: () => createBinderFlow(b.id) },
      { icon: '📂', label: 'Déplacer', fn: () => moveBinder(b) },
      { icon: '☑', label: 'Choisir des notes', fn: () => pickNotesSheet(b) },
      { icon: '📄', label: 'PDF', fn: () => printKeys(notesUnder(b.id).map(n => 'n:' + n.id)) },
      { icon: '🗑', label: 'Supprimer le classeur', fn: () => deleteBinder(b), cls: 'danger' },
    ]);
  }
  const empty = unfiled ? 'Tout est classé.' : subs.length ? 'Aucune note directement dans ce classeur.' : 'Ce classeur est vide.<br>Crée une note ici, ou choisis des notes existantes.';
  const view = binderView(), cols = COLS[view], entries = notes.map(n => fileEntry(n, r.id, view)).join('');
  const branches = view === 'list' && !unfiled ? treeHTML(b.id, (n, id) => fileEntry(n, id, view)) : '';
  const searchable = notes.length || (view === 'list' && subs.length);
  const folders = !unfiled && !cols && view !== 'list' && subs.length ? `<div class="tiles">${subs.map(binderTile).join('')}</div>` : '';
  const list = cols ? `<div id="b-list" class="tiles cols-${cols}">${subs.map(binderTile).join('')}${entries}</div>${notes.length || subs.length ? '' : `<p class="empty">${empty}</p>`}`
    : view === 'list' ? `<div id="b-list" class="tree-list">${branches}${entries}${notes.length || subs.length ? '' : `<p class="empty">${empty}</p>`}</div>`
      : `<div id="b-list">${entries || `<p class="empty">${empty}</p>`}</div>`;
  app.innerHTML = `<div class="row binder-acts"><button class="btn-gold grow" id="b-add">${unfiled ? '＋ Créer' : '＋ Créer ici'}</button>
      ${unfiled ? '' : '<button type="button" class="new-side" id="b-pick"><span aria-hidden="true">☑</span>Choisir des notes</button><button type="button" class="new-side" id="b-sub"><span aria-hidden="true">＋</span>Sous-dossier</button>'}
      ${unfiled ? '' : '<button type="button" class="new-side ico-only" id="b-look" title="Couleur et icône" aria-label="Couleur et icône"><span aria-hidden="true">🎨</span></button>'}</div>
    ${folders}${searchable ? searchHTML('b-q', 'Rechercher…', bdQ) : ''}${list}`;
  bindTree(app);
  const search = () => {
    const words = norm(bdQ).split(/\s+/).filter(Boolean);
    const box = $('#b-list', app); box.classList.toggle('searching', !!words.length);   // une recherche regarde aussi dans les dossiers repliés
    $$('.cl-li', box).forEach(el => { const n = noteById(el.dataset.id); el.hidden = !words.every(w => norm(noteTitle(n) + ' ' + noteText(n)).includes(w)); });
  };
  const q = $('#b-q', app); if (q) { q.oninput = debounce(e => { bdQ = e.target.value; search(); }, 120); search(); }
  $('#b-add', app).onclick = quickAddSheet;
  const pick = $('#b-pick', app); if (pick) pick.onclick = () => pickNotesSheet(b);
  const look = $('#b-look', app); if (look) look.onclick = () => lookSheet(b);
  const sub = $('#b-sub', app); if (sub) sub.onclick = () => createBinderFlow(b.id);
};
