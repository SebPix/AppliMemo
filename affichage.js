/* « Affichage » : l'onglet déroulant d'une note (Classer, Arborescence), la fenêtre d'arborescence,
 * et les modes d'affichage (icônes / liste) des classeurs et de la Bibliothèque. */
'use strict';

/* ---------- Onglet « Affichage » de la bande sous la barre du haut (même modèle que « Mise en forme » et « Ajouts ») ---------- */
const viewBarActions = { file: null, tree: null };
Rich.mountRows($('#view-bar'), ['<button type="button" data-vw="file"><span>📁</span><b></b></button><button type="button" data-vw="tree"><span>🌳</span>Arborescence</button>'],
  { key: 'applimemo2.view.rows', def: '0', tab: $('#ft-view'), label: 'Affichage' });
$('#view-bar').addEventListener('click', e => { const b = e.target.closest('button[data-vw]'), fn = b && viewBarActions[b.dataset.vw]; if (fn) fn(); });
/** Appelé par la page d'une note : filed = nombre de classeurs qui la contiennent. */
function setViewBar({ filed, onFile, onTree }) {
  viewBarActions.file = onFile; viewBarActions.tree = onTree;
  $('#view-bar [data-vw=file] b').textContent = filed ? `Classer (${filed})` : 'Classer · non classée';
  $('#ft-view').dataset.on = '1';
}

/* ---------- Arborescence : fenêtre centrale sur fond flouté ---------- */
function treePop(n) {
  const root = new Map();   // chemins des classeurs de la note, fusionnés : id → { b, kids, here }
  bindersOf(n).forEach(b => {
    let level = root, node;
    lineage(b).forEach(x => { node = level.get(x.id) || level.set(x.id, { b: x, kids: new Map(), here: false }).get(x.id); level = node.kids; });
    node.here = true;
  });
  const leaf = `<li><strong class="tp-here" aria-current="page">${noteIcon(n)} ${esc(noteTitle(n))}</strong></li>`;
  const draw = level => [...level.values()].map(({ b, kids, here }) => `<li><a href="#/classeur/${b.id}" style="${colorVars(binderColor(b))}">${binderIcon(b)} ${esc(b.name)}</a>
    <ul>${draw(kids)}${here ? leaf : ''}</ul></li>`).join('');
  const inner = root.size ? draw(root) : `<li><a href="#/classeur/${UNFILED}">📄 Non classé</a><ul>${leaf}</ul></li>`;
  const p = $('#pop');
  p.innerHTML = `<div class="pop-card tree-card" role="dialog" aria-label="Arborescence"><h3>Arborescence</h3><ul class="tp"><li><a href="#/classeurs">${FAN_ICON} Classeurs</a><ul>${inner}</ul></li></ul>
    <button type="button" class="btn-gold" data-ok>Fermer</button></div>`;
  p.hidden = false;
  $('.pop-card', p).onclick = e => {
    e.stopPropagation();   // seul un toucher en dehors (ou « Fermer ») referme
    const a = e.target.closest('a');
    if (a) { e.preventDefault(); closePop(); nav(a.getAttribute('href')); } else if (e.target.closest('[data-ok]')) closePop();
  };
}

/* ---------- Modes d'affichage des fichiers et dossiers ---------- */
const VIEW_MODES = { sm: ['▪▪▪▪', 'Petites icônes', '4 par ligne'], md: ['▪▪▪', 'Moyennes icônes', '3 par ligne'], lg: ['▪▪', 'Grandes icônes', '2 par ligne'], list: ['☰', 'Liste', ''] };
const COLS = { sm: 4, md: 3, lg: 2 };
/** Fenêtre centrale de choix ; options : [[clé, icône, libellé, précision]]. */
function viewSheet(current, options, onPick) {
  openSheet(`<h3>Affichage</h3><div class="btn-list">${options.map(([k, ic, label, desc]) => `<button type="button" class="keepopt" data-k="${k}"><span class="ko-ic vm-ic">${ic}</span>
    <span class="grow"><strong>${label}</strong>${desc ? `<br><span class="meta">${desc}</span>` : ''}</span>${k === current ? '<b>✓</b>' : ''}</button>`).join('')}</div>`, c =>
    $$('[data-k]', c).forEach(b => (b.onclick = () => { closeSheet(); onPick(b.dataset.k); })));
}
/** Classeurs : « Standard » (dossiers en tuiles, fichiers en lignes) reste le choix de départ. */
const binderView = () => (VIEW_MODES[prefs.binderView] ? prefs.binderView : '');
const binderViewSheet = () => viewSheet(binderView(), [['', '▤', 'Standard', 'Dossiers en tuiles, fichiers en lignes'],
  ...['sm', 'md', 'lg'].map(k => [k, ...VIEW_MODES[k]]), ['list', '☰', 'Liste', 'Arborescence : chaque dossier et son contenu en retrait']],
  k => { prefs.binderView = k; savePrefs(); render(); });
/** Bibliothèque : la liste reste le choix de départ. */
const libView = () => (COLS[prefs.libView] ? prefs.libView : 'list');
const libViewSheet = () => viewSheet(libView(), ['list', 'lg', 'md', 'sm'].map(k => [k, ...VIEW_MODES[k]]), k => { prefs.libView = k; savePrefs(); render(); });

/** Contenu d'une tuile de fichier. */
const gtileInner = n => `<span class="gt-ic">${isEph(n) ? ephGlass : noteIcon(n)}</span><span class="nm">${titleHTML(noteTitle(n))}</span>${n.fav && !isEph(n) ? '<b class="gt-fav">★</b>' : ''}${lockBadge(n)}`;
/** Fichier en tuile. Appui d'1 s : toutes les options (voir rowswipe.js) ; une tuile ne se glisse pas vers la gauche. */
const noteTile = (n, { href = '#/note/' + n.id, from = '', color = docColor(n, from), cls = '' } = {}) => `<div class="rsw noswipe" data-nid="${n.id}"><a class="gtile ${cls} ${isEph(n) ? 'eph' : ''} ${color ? 'bcol' : ''} ${keepClass(n)}" style="${colorVars(color)}" href="${href}">${gtileInner(n)}</a></div>`;
