/* Navigation par glissement horizontal entre les rubriques (en boucle) :
 *   MENU → Classeurs → Mémos → Bibliothèque → Accès rapide → MENU → …
 * Doigt de la droite vers la gauche = rubrique suivante. Inactif sur les Préférences. */
'use strict';
const SWIPE_RING = ['menu', 'classeurs', 'memos', 'lib', 'quick'];
function swipeIndex() {
  const r = parseRoute();
  if (r.name === 'menu') return 0;
  const t = tabOf(r);
  return SWIPE_RING.indexOf(t === 'biblio' ? (libOverview ? 'quick' : 'lib') : t);   // -1 : Préférences
}
function swipeGo(dir) {
  const i = swipeIndex(); if (i < 0) return;
  const k = SWIPE_RING[(i + dir + SWIPE_RING.length) % SWIPE_RING.length];
  slideDir = dir;
  if (k === 'lib' || k === 'quick') { libOverview = k === 'quick'; nav('#/biblio'); }
  else nav(k === 'menu' ? '#/menu' : rememberedHash(k));
}
(() => {
  let sx = 0, sy = 0, st = 0, armed = false;
  const hScroller = el => { for (let p = el; p && p !== document.body; p = p.parentElement) {   // contenu qui défile latéralement : le geste lui appartient
    const o = getComputedStyle(p).overflowX; if ((o === 'auto' || o === 'scroll') && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
  document.addEventListener('touchstart', e => {
    armed = false;
    if (e.touches.length !== 1 || swipeIndex() < 0) return;
    const t = e.touches[0], el = e.target;
    if (t.clientX < 24) return;   // bord gauche : geste « retour » d'iOS
    if (!$('#sheet').hidden || !$('#pop').hidden) return;
    if (!el.closest || el.closest('input, textarea, select, [contenteditable], audio, .rsw, .menu-row1, .topbar, .tabbar, .selbar, .moving, .dragging, .lifting, .amelio') || hScroller(el)) return;
    armed = true; sx = t.clientX; sy = t.clientY; st = Date.now();
  }, { passive: true });
  document.addEventListener('touchend', e => {
    if (!armed) return; armed = false;
    if (document.body.classList.contains('dnd') || Date.now() < (window.dndUntil || 0)) return;   // glisser-déposer (glisser.js)
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) < 70 || Math.abs(dx) < 2 * Math.abs(dy) || Date.now() - st > 800) return;   // franc, horizontal et assez vif
    swipeGo(dx < 0 ? 1 : -1);
  }, { passive: true });
  document.addEventListener('touchcancel', () => { armed = false; }, { passive: true });
})();

/* ---------- Titre en grand (notes et mémos) : glisser sur la barre du haut = passer à une autre note ----------
 * Une seule suite, qui enchaîne trois groupes, sans doublon :
 *   1. les onglets ouverts ; 2. puis les fichiers mémorisés comme récents (du plus récent aux plus anciens) ;
 *   3. puis tous les autres fichiers, type par type : d'abord le type de la note de départ (note, note rapide, note datée, écriture, coffre-fort…), puis
 *      les autres types, chacun dans l'ordre de sa liste. La suite ne s'arrête qu'après le dernier fichier de la dernière rubrique.
 * Doigt de la droite vers la gauche = suivant dans la suite, de la gauche vers la droite = précédent. Une bulle annonce le changement de groupe ;
 * pas de retour au début. Une note ouverte ainsi n'a pas d'onglet tant que son contenu n'est pas modifié. La suite est figée tant qu'on enchaîne les glissements : ouvrir une note la ramène en tête des récents et en fait un
 * onglet, ce qui sinon changerait l'ordre en route. */
const noteSwipe = (() => {
  let snap = null;   // { items : [{ id, hash, group }], i }
  const kindOf = n => (n.lock ? 'lock' : n.type === 'divers' ? noteKind(n) : n.type);
  const hashFor = (id, hash) => { const r = parseRoute(hash); return r.binder && !binderExists(r.binder) ? '#/note/' + id : hash; };
  const KIND_NAME = { note: 'Notes', quick: 'Notes rapides', dated: 'Notes datées', lock: 'Coffres-forts' };
  const kindName = k => KIND_NAME[k] || (TYPE_META[k] && TYPE_META[k].label) || k;
  const KIND_ORDER = () => ['note', 'quick', 'dated', ...Object.keys(TYPE_META).filter(k => k !== 'divers' && k !== 'password'), 'lock'];   // ordre des rubriques ; le coffre-fort en dernier
  const groupName = (g, first) => g === 'tabs' ? 'Onglets ouverts' : g === 'recents' ? 'Fichiers récents' : (first ? 'Même type : ' : 'Type suivant : ') + kindName(g.slice(5));
  function build(id) {
    const items = [], seen = new Set();
    const add = (nid, hash, group) => { if (noteById(nid) && !seen.has(nid)) { seen.add(nid); items.push({ id: nid, hash: hashFor(nid, hash), group }); } };
    openTabs.forEach(t => add(t.id, t.hash, 'tabs'));
    for (const h of [location.hash, ...lastList()]) { const r = parseRoute(h); if (r.name === 'note') add(r.id, h, 'recents'); }
    const all = activeNotes(), start = kindOf(noteById(id)), order = KIND_ORDER(), rank = k => (order.includes(k) ? order.indexOf(k) : order.length);
    [...new Set(all.map(kindOf))].sort((a, b) => (b === start) - (a === start) || rank(a) - rank(b)).forEach(k =>   // le type de départ d'abord
      all.filter(n => kindOf(n) === k).sort((a, b) => (b.fav - a.fav) || noteTitle(a).localeCompare(noteTitle(b), 'fr')).forEach(n => add(n.id, '#/note/' + n.id, 'type:' + k)));
    return { items, i: items.findIndex(x => x.id === id), start };
  }
  function go(dir) {
    const r = parseRoute(); if (r.name !== 'note' || !noteById(r.id)) return;
    if (!(snap && snap.items[snap.i] && snap.items[snap.i].hash === location.hash)) snap = build(r.id);
    const j = snap.i + dir, from = snap.items[snap.i];
    if (snap.items.length < 2) return toast('Aucun autre fichier vers lequel aller.');
    if (j < 0 || j >= snap.items.length) return toast(dir < 0 ? 'C’est le premier fichier de la suite.' : 'C’est la fin : plus aucun autre fichier.');
    const to = snap.items[j];
    snap.i = j; slideDir = dir; swipeOpened = to.id; nav(to.hash);   // swipeOpened : pas d'onglet pour cette ouverture (app.js)
    if (to.group !== from.group) toast(groupName(to.group, to.group === 'type:' + snap.start));
  }
  let sx = 0, sy = 0, st = 0, armed = false;
  const bar = $('.topbar');
  bar.addEventListener('pointerdown', e => {
    armed = document.body.classList.contains('big-title') && e.isPrimary && !e.target.closest('button, a') && $('#sheet').hidden && $('#pop').hidden;
    sx = e.clientX; sy = e.clientY; st = Date.now();
  });
  bar.addEventListener('pointerup', e => {
    if (!armed) return; armed = false;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) < 60 || Math.abs(dx) < 1.6 * Math.abs(dy) || Date.now() - st > 900) return;
    noteSwipe.quiet = Date.now() + 400;   // le clic qui suit un glisser à la souris ne doit pas rendre la barre complète
    go(dx < 0 ? 1 : -1);
  });
  bar.addEventListener('pointercancel', () => { armed = false; });
  return { go, quiet: 0 };
})();
