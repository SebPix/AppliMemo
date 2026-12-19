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
    if (!el.closest || el.closest('input, textarea, select, [contenteditable], audio, .rsw, .topbar, .tabbar, .selbar, .moving, .dragging, .lifting, .amelio') || hScroller(el)) return;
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
 * Le mode se choisit tout seul, d'après la note affichée :
 *   1. elle est dans les onglets ouverts (au moins 2) : d'onglet à onglet ;
 *   2. sinon, si au moins 2 fichiers sont mémorisés comme récents : du plus récent aux plus anciens ;
 *   3. sinon : d'un fichier à l'autre du même type (note, note rapide, note datée, écriture, coffre-fort…), dans l'ordre de leur liste.
 * Doigt de la droite vers la gauche = suivant (l'onglet de droite, le fichier plus ancien, le suivant de la liste). Pas de retour au début.
 * La liste est figée tant qu'on enchaîne les glissements : ouvrir une note la ramène en tête des récents, ce qui sinon dérangerait l'ordre. */
const noteSwipe = (() => {
  let snap = null;   // { kind, items : adresses, i, }
  const kindOf = n => (n.lock ? 'lock' : n.type === 'divers' ? noteKind(n) : n.type);
  const hashFor = (id, hash) => { const r = parseRoute(hash); return r.binder && !binderExists(r.binder) ? '#/note/' + id : hash; };
  function build(id) {
    const tabs = openTabs.filter(t => noteById(t.id));
    if (tabs.length >= 2 && tabs.some(t => t.id === id)) return { kind: 'tabs', items: tabs.map(t => hashFor(t.id, t.hash)), i: tabs.findIndex(t => t.id === id) };
    const seen = new Set(), rec = [];
    for (const h of [location.hash, ...lastList()]) { const r = parseRoute(h); if (r.name === 'note' && noteById(r.id) && !seen.has(r.id)) { seen.add(r.id); rec.push({ id: r.id, hash: hashFor(r.id, h) }); } }
    if (rec.length >= 2) return { kind: 'recents', items: rec.map(x => x.hash), i: rec.findIndex(x => x.id === id) };
    const cur = noteById(id), same = activeNotes().filter(n => kindOf(n) === kindOf(cur)).sort((a, b) => (b.fav - a.fav) || noteTitle(a).localeCompare(noteTitle(b), 'fr'));
    return { kind: 'type', items: same.map(n => '#/note/' + n.id), i: same.findIndex(n => n.id === id) };
  }
  const END = { tabs: ['Premier onglet.', 'Dernier onglet.'], recents: ['C’est le fichier le plus récent.', 'C’est le plus ancien fichier mémorisé.'], type: ['Premier fichier de ce type.', 'Dernier fichier de ce type.'] };
  function go(dir) {
    const r = parseRoute(); if (r.name !== 'note' || !noteById(r.id)) return;
    const here = location.hash;
    if (!(snap && snap.items[snap.i] === here)) snap = build(r.id);
    const j = snap.i + dir;
    if (snap.items.length < 2) return toast('Aucun autre fichier vers lequel aller.');
    if (j < 0 || j >= snap.items.length) return toast(END[snap.kind][dir < 0 ? 0 : 1]);
    snap.i = j; slideDir = dir; nav(snap.items[j]);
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
