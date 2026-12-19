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
  const kbHeight = () => Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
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
  /** Ce qui défile : le texte de la page (#app) quand le clavier est ouvert ou en plein écran, sinon le corps de la page
   *  (html et body ont tous deux overflow-x: hidden, donc body défile seul) ou la fenêtre. */
  const scroller = () => (document.body.classList.contains('kb-on') || document.body.classList.contains('note-full') ? $('#app') : document.body.scrollHeight > document.body.clientHeight + 1 ? document.body : document.scrollingElement);
  /** Clavier ouvert : la page passe en deux parties, barre du haut fixe (avec ses bandes) et texte défilant dans le reste de l'écran visible. */
  function setKeyboard(on) {
    const b = document.body, was = b.classList.contains('kb-on');
    if (on === was) return;
    if (!b.classList.contains('note-full')) {   // la position de lecture passe d'un défilement à l'autre
      if (on) { const y = scroller().scrollTop; b.classList.add('kb-on'); $('#app').scrollTop = y; b.scrollTop = 0; document.scrollingElement.scrollTop = 0; }
      else { const y = $('#app').scrollTop; b.classList.remove('kb-on'); scroller().scrollTop = y; }
    } else b.classList.toggle('kb-on', on);
  }
  function ensure() {
    const kb = kbHeight(), root = document.documentElement.style;
    setKeyboard(kb > 120 && !!editing());
    root.setProperty('--vvtop', Math.round(vv.offsetTop) + 'px'); root.setProperty('--vvh', Math.round(vv.height) + 'px');
    const el = editing(); if (!el) return;
    const tab = $('.tabbar'), top = Math.max($('.topbar').getBoundingClientRect().bottom, vv.offsetTop) + MARGIN;
    const bottom = vv.offsetTop + vv.height - MARGIN - (kb > 120 ? 0 : tab.offsetHeight);
    const r = caretRect(el, bottom - top);
    const d = r.bottom > bottom ? r.bottom - bottom : r.top < top ? r.top - top : 0;
    if (Math.abs(d) < 2) return;
    scroller().scrollBy(0, d);
  }
  let raf = 0;
  const soon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(ensure); };
  // le clavier apparaît avec une animation : on revérifie pendant qu'il se déploie
  document.addEventListener('focusin', () => { if (editing()) [0, 120, 300, 600].forEach(t => setTimeout(ensure, t)); });
  document.addEventListener('focusout', () => setTimeout(() => { if (!editing()) ensure(); }, 50));
  vv.addEventListener('resize', soon);
  vv.addEventListener('scroll', soon);
  document.addEventListener('selectionchange', soon);   // le curseur avance en écrivant, ou on le déplace
})();
