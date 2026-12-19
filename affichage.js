/* « Affichage » : l'onglet déroulant d'une note (Classer, Arborescence), la fenêtre d'arborescence,
 * et les modes d'affichage (icônes / liste) des classeurs et de la Bibliothèque. */
'use strict';

/* ---------- Onglet « Affichage » de la bande sous la barre du haut (même modèle que « Mise en forme » et « Ajouts ») ---------- */
const viewBarActions = { file: null, tree: null, full: () => enterFull() };
Rich.bars.view = Rich.mountRows($('#view-bar'), ['<button type="button" data-vw="file"><span>📁</span><b></b></button><button type="button" data-vw="tree"><span>🌳</span>Arborescence</button><button type="button" data-vw="full"><span>⛶</span>Plein écran</button>'],
  { key: 'applimemo2.view.rows', def: '0', tab: $('#ft-view'), label: 'Affichage' });
$('#view-bar').addEventListener('click', e => { const b = e.target.closest('button[data-vw]'), fn = b && viewBarActions[b.dataset.vw]; if (fn) fn(); });
/** Appelé par la page d'une note : filed = nombre de classeurs qui la contiennent. */
function setViewBar({ filed, onFile, onTree }) {
  viewBarActions.file = onFile; viewBarActions.tree = onTree;
  $('#view-bar [data-vw=file] b').textContent = filed ? `Classer (${filed})` : 'Classer · non classée';
  $('#ft-view').dataset.on = '1';
}

/* ---------- Plein écran : le contenu de la note occupe tout l'écran ; la croix (ou Échap) en sort ----------
 * Barres du haut et du bas masquées (body.note-full, voir styles.css). On quitte aussi en changeant de page. */
const fullBtn = Object.assign(document.createElement('button'), { type: 'button', className: 'full-x', hidden: true, textContent: '✕' });
fullBtn.setAttribute('aria-label', 'Quitter le plein écran'); fullBtn.title = 'Quitter le plein écran';
document.body.appendChild(fullBtn);
function enterFull() {
  document.body.classList.add('note-full'); fullBtn.hidden = false;
  const el = document.documentElement;   // en plus, si le navigateur sait : vrai plein écran (inconnu sur iPhone, ignoré)
  try { const p = el.requestFullscreen && !document.fullscreenElement ? el.requestFullscreen() : null; if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignoré */ }
}
function exitFull() {
  if (!document.body.classList.contains('note-full')) return;
  document.body.classList.remove('note-full'); fullBtn.hidden = true;
  try { if (document.fullscreenElement && document.exitFullscreen) { const p = document.exitFullscreen(); if (p && p.catch) p.catch(() => {}); } } catch (e) { /* ignoré */ }
}
fullBtn.addEventListener('click', exitFull);
document.addEventListener('keydown', e => { if (e.key === 'Escape') exitFull(); });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) exitFull(); });   // sorti par le navigateur (Échap, geste)
window.addEventListener('hashchange', exitFull);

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

/* ---------- Modes d'affichage des listes de documents (et des dossiers) ----------
 * Bouton à droite du titre : un clic passe à la vue suivante ; maintenu 1 s, il ouvre la fenêtre « Affichage »,
 * où l'on choisit une vue et celle « par défaut ». Une page = une clé (voir viewKey) ; tous les classeurs partagent « classeurs ».
 * La vue en cours dure tant que l'appli est ouverte ; à l'ouverture, c'est celle par défaut (prefs.viewDef, propre à l'appareil). */
const VIEW_MODES = { sm: ['▪▪▪▪', 'Petites icônes', '4 par ligne'], md: ['▪▪▪', 'Moyennes icônes', '3 par ligne'], lg: ['▪▪', 'Grandes icônes', '2 par ligne'], list: ['☰', 'Liste', ''] };
const COLS = { sm: 4, md: 3, lg: 2 };
const LIST_OPTS = ['list', 'lg', 'md', 'sm'].map(k => [k, ...VIEW_MODES[k]]);
const BINDER_OPTS = [['', '▤', 'Standard', 'Dossiers en tuiles, fichiers en lignes'], ...['sm', 'md', 'lg'].map(k => [k, ...VIEW_MODES[k]]),
  ['list', '☰', 'Liste', 'Arborescence : chaque dossier et son contenu en retrait']];
const CAL_OPTS = [['list', '☰', 'Liste', '1 ligne par évènement'], ['full', '▤', 'Évènements entiers', 'Tout est déroulé'],
  ...['lg', 'md', 'sm'].map(k => [k, ...VIEW_MODES[k]])];
const VIEW_EXTRA = {};   // clé → { label, fn } : un bouton de plus au bas de la fenêtre « Affichage » (voir calendrier.js)
const viewNow = {};   // clé → vue choisie depuis l'ouverture de l'appli
const viewOpts = key => (key === 'classeurs' ? BINDER_OPTS : key === 'calendrier' ? CAL_OPTS : LIST_OPTS);
const knownView = (key, k) => viewOpts(key).some(o => o[0] === k);
function defaultView(key) {
  const d = (prefs.viewDef || {})[key], old = key === 'lib' ? prefs.libView : key === 'classeurs' ? prefs.binderView : undefined;   // old : choix fait avant cette version
  return [d, old, viewOpts(key)[0][0]].find(k => knownView(key, k));
}
const viewOf = key => (knownView(key, viewNow[key]) ? viewNow[key] : defaultView(key));
const binderView = () => viewOf('classeurs');
const libView = () => viewOf('lib');
/** La page affichée a-t-elle une liste de documents ? Sa clé, sinon ''. */
function viewKey(r) {
  if (r.name === 'biblio') return libOverview ? 'quick' : 'lib';
  if (r.name === 'classeurs' || r.name === 'classeur') return 'classeurs';
  if (r.name === 'type') return TYPE_META[r.type] ? r.type : '';
  return ['memos', 'tag', 'calendrier'].includes(r.name) ? r.name : '';
}
/** Redessine la page sans la faire remonter. */
function redrawView() { const y = window.scrollY, by = document.body.scrollTop; render(); document.body.scrollTop = by; if (y) window.scrollTo(0, y); }
function setView(key, k) { viewNow[key] = k; redrawView(); }
/** Clic : la vue suivante. */
function nextView(key) {
  const opts = viewOpts(key), i = opts.findIndex(o => o[0] === viewOf(key)), next = opts[(i + 1) % opts.length];
  setView(key, next[0]); toast(next[2]);
}
/** Fenêtre « Affichage » : la vue à montrer (✓) et celle par défaut (case cochée). */
function viewSheet(key) {
  const cur = viewOf(key), def = defaultView(key);
  openSheet(`<h3>Affichage</h3><div class="vm-head meta">Affichage par défaut</div><div class="btn-list">${viewOpts(key).map(([k, ic, label, desc]) => `<div class="vm-row">
    <button type="button" class="keepopt grow" data-k="${k}"><span class="ko-ic vm-ic">${ic}</span><span class="grow"><strong>${label}</strong>${desc ? `<br><span class="meta">${desc}</span>` : ''}</span>${k === cur ? '<b>✓</b>' : ''}</button>
    <label class="vm-def"><input type="checkbox" data-def="${k}" ${k === def ? 'checked' : ''} aria-label="Affichage par défaut : ${label}"></label></div>`).join('')}</div>
    ${VIEW_EXTRA[key] ? `<div class="btn-list" style="margin-top:12px"><button type="button" data-extra>${VIEW_EXTRA[key].label}</button></div>` : ''}`, c => {
    if (VIEW_EXTRA[key]) $('[data-extra]', c).onclick = () => { closeSheet(); VIEW_EXTRA[key].fn(); };
    $$('[data-k]', c).forEach(b => (b.onclick = () => { closeSheet(); setView(key, b.dataset.k); }));
    $$('[data-def]', c).forEach(b => (b.onchange = () => {
      const k = b.dataset.def;   // une seule case cochée : la décocher ne change rien
      prefs.viewDef = { ...prefs.viewDef, [key]: k }; savePrefs(); setView(key, k); viewSheet(key);
    }));
  });
}
/** Appelé par render() : montre le bouton sur les pages à liste. */
function viewButton(r) {
  const key = viewKey(r), b = $('#top-view');
  b.hidden = !key; b.dataset.key = key;
  $('.top-row').classList.toggle('has-view', !!key);
}
(() => {
  const b = $('#top-view');
  let timer = 0, long = false, x = 0, y = 0;
  const cancel = () => clearTimeout(timer);
  b.addEventListener('pointerdown', e => {
    cancel(); long = false; x = e.clientX; y = e.clientY;
    if (e.button > 0) return;
    timer = setTimeout(() => { long = true; if (navigator.vibrate) navigator.vibrate(15); viewSheet(b.dataset.key); }, 1000);
  });
  b.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - x, e.clientY - y) > 12) cancel(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => b.addEventListener(t, cancel));
  b.addEventListener('touchend', e => { if (long && e.cancelable) e.preventDefault(); });   // le doigt qui se lève ne doit pas refermer la fenêtre
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('click', () => { if (!long && $('#sheet').hidden) nextView(b.dataset.key); long = false; });
})();

/** Des documents : en lignes (rows) ou en tuiles, selon la vue. */
function docList(notes, view, row, tileOpts = () => ({})) {
  const cols = COLS[view];
  return cols && notes.length ? `<div class="tiles cols-${cols}">${notes.map(n => noteTile(n, tileOpts(n))).join('')}</div>` : notes.map(row).join('');
}
/** Contenu d'une tuile de fichier. */
const gtileInner = n => `<span class="gt-ic">${isEph(n) ? ephGlass : noteIcon(n)}</span><span class="nm">${titleHTML(noteTitle(n))}</span>${n.fav && !isEph(n) ? '<b class="gt-fav">★</b>' : ''}${lockBadge(n)}`;
/** Fichier en tuile. Appui d'1 s : toutes les options (voir rowswipe.js) ; une tuile ne se glisse pas vers la gauche. */
const noteTile = (n, { href = '#/note/' + n.id, from = '', color = docColor(n, from), cls = '' } = {}) => `<div class="rsw noswipe" data-nid="${n.id}"><a class="gtile ${cls} ${isEph(n) ? 'eph' : ''} ${color ? 'bcol' : ''} ${keepClass(n)}" style="${colorVars(color)}" href="${href}">${gtileInner(n)}</a></div>`;
