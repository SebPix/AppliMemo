/* Clavier à l'écran (iPhone, iPad) : le curseur, ou la sélection, reste visible quand le clavier se déploie.
 * Le clavier ne change pas la page, il recouvre le bas de l'écran (« visual viewport ») : on mesure la zone réellement visible
 * (sous la barre du haut, au-dessus du clavier) et on fait défiler la page de ce qui manque. Rien ne bouge si le curseur est déjà visible. */
'use strict';
(() => {
  const vv = window.visualViewport;
  if (!vv || !matchMedia('(pointer: coarse)').matches) return;   // écran tactile seulement
  const EDIT = 'textarea, [contenteditable="true"], input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=range]):not([type=color]):not([type=file])';
  const MARGIN = 16;
  /** Champ en cours de saisie dans la page (les fenêtres flottantes se placent seules). */
  const editing = () => { const a = document.activeElement; return a && a.matches && a.matches(EDIT) && a.closest('#app') ? a : null; };
  /** Hauteur du clavier. On compare la hauteur visible à celle de la fenêtre, SANS retirer le décalage (offsetTop) : à l'ouverture du clavier iOS fait glisser la partie
   *  visible vers le bas (offsetTop > 0) pour montrer le curseur, et en le retirant on trouvait un clavier de 0 : la page n'était pas placée dans la partie visible,
   *  la barre du haut restait fixe hors de l'écran et on ne pouvait pas remonter au-delà de la première ligne. Zoom par pincement : pas de clavier. */
  const kbHeight = () => vv.scale > 1.05 ? 0 : Math.max(0, Math.round(window.innerHeight - vv.height));
  /** Rectangle du curseur (ou de la fin de la sélection si elle est plus haute que la zone visible), dans l'écran. */
  function caretRect(el, room) {
    const s = getSelection();
    if (!el.isContentEditable || !s.rangeCount || !el.contains(s.focusNode)) return el.getBoundingClientRect();
    const r = s.getRangeAt(0).cloneRange(), rects = [...r.getClientRects()].filter(x => x.height > 0);
    if (rects.length) { const all = r.getBoundingClientRect(); return all.height <= room ? all : rects[rects.length - 1]; }
    const n = r.startContainer;   // curseur sans rectangle (fin de ligne, ligne vide) : le caractère qui précède, sinon la ligne
    if (n.nodeType === 3 && r.startOffset > 0) { const p = document.createRange(); p.setStart(n, r.startOffset - 1); p.setEnd(n, r.startOffset); const x = [...p.getClientRects()].filter(q => q.height > 0).pop(); if (x) return x; }
    const e = n.nodeType === 1 ? (n.childNodes[r.startOffset] && n.childNodes[r.startOffset].nodeType === 1 ? n.childNodes[r.startOffset] : n) : n.parentElement, b = e.getBoundingClientRect();
    return e === el ? { top: b.top, bottom: b.top + 30 } : b;
  }
  /** Ce qui défile : le corps de la page (html et body ont tous deux overflow-x: hidden, donc body défile seul, et, clavier ouvert, il tient dans la partie visible),
   *  le texte en plein écran (#app), ou la fenêtre. */
  const scroller = () => (document.body.classList.contains('note-full') ? $('#app') : document.body.scrollHeight > document.body.clientHeight + 1 || document.body.classList.contains('kb-on') ? document.body : document.scrollingElement);
  /** Clavier ouvert : la page passe dans la partie visible de l'écran, barre du haut comprise ; la position de lecture est conservée. */
  function setKeyboard(on) {
    const b = document.body, was = b.classList.contains('kb-on');
    if (on === was) return;
    const sc = scroller(), y = sc.scrollTop;
    b.classList.toggle('kb-on', on);
    scroller().scrollTop = y; document.scrollingElement.scrollTop = 0;
  }
  /** `follow` : faut-il aussi ramener le curseur dans la zone visible ? Seulement quand c'est lui qui a bougé (frappe, déplacement, clavier qui s'ouvre) :
   *  iOS signale « selectionchange » et le défilement du viewport visuel pendant qu'on fait défiler la page, la sélection n'ayant pas bougé ; la suivre alors
   *  empêche de remonter vers les bandes et le titre. */
  function ensure(follow = true) {
    const kb = kbHeight(), root = document.documentElement.style;
    setKeyboard(kb > 120 && !!editing());
    root.setProperty('--vvtop', Math.round(vv.offsetTop) + 'px'); root.setProperty('--vvh', Math.round(vv.height) + 'px');
    const el = editing(); if (!el || !follow) return;
    const tab = $('.tabbar'), pinned = !document.body.classList.contains('kb-on'), top = (pinned ? Math.max($('.topbar').getBoundingClientRect().bottom, vv.offsetTop) : vv.offsetTop) + MARGIN;   // clavier ouvert, la barre du haut défile avec le texte
    const bottom = vv.offsetTop + vv.height - MARGIN - (kb > 120 ? 0 : tab.offsetHeight);
    const r = caretRect(el, bottom - top);
    const d = r.bottom > bottom ? r.bottom - bottom : r.top < top ? r.top - top : 0;
    if (Math.abs(d) < 2) return;
    scroller().scrollBy(0, d);
  }
  let raf = 0, follow = false;
  const soon = f => { follow = follow || f; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { const f2 = follow; follow = false; ensure(f2); }); };
  let sig = null;   // la sélection telle qu'on l'a vue la dernière fois
  const selSig = () => { const s = getSelection(); return s.rangeCount ? [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset] : null; };
  const selMoved = () => { const s = selSig(), moved = !(s && sig && s.every((v, i) => v === sig[i])); sig = s; return moved; };
  // le clavier apparaît avec une animation : on revérifie pendant qu'il se déploie
  document.addEventListener('focusin', () => { if (editing()) [0, 120, 300, 600].forEach(t => setTimeout(() => ensure(true), t)); });
  document.addEventListener('focusout', () => setTimeout(() => { if (!editing()) ensure(false); }, 50));
  vv.addEventListener('resize', () => soon(true));   // le clavier s'ouvre, se ferme ou change de taille
  vv.addEventListener('scroll', () => soon(false));   // la partie visible a glissé : on remet la page à sa place, sans toucher au défilement
  document.addEventListener('selectionchange', () => soon(selMoved()));   // le curseur avance en écrivant, ou on le déplace ; sinon (défilement) on le laisse
})();
