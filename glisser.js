/* Classeurs : glisser-déposer un fichier ou un dossier dans un dossier.
 *  - Souris : cliquer et glisser (vers la gauche sur une ligne : ses options, comme avant).
 *  - Doigt : maintenir un court instant (l'élément se soulève), puis glisser. Sans bouger, au bout d'1 s : les options.
 * Un fichier déplacé quitte le dossier d'où on l'a pris et garde ses autres classeurs.
 * Balisage : source = [data-drag-b="id"] (dossier) ou .cl-li[data-id][data-from] (fichier) ; cible = [data-drop="id | aucun | ''"]. */
'use strict';

(() => {
  const LIFT = 320, MENU = 950;   // ms
  let d = null, mute = 0;

  const onPage = () => { const r = parseRoute(); return r.name === 'classeurs' || r.name === 'classeur'; };

  /* ---------- Les deux déplacements ---------- */
  function redraw() { const y = window.scrollY, by = document.body.scrollTop; render(); document.body.scrollTop = by; if (y) window.scrollTo(0, y); }
  const nameOf = id => { const b = binderById(id); return b ? b.name : 'Non classé'; };
  function moveFolder(id, to) {
    const b = binderById(id); if (!b) return;
    if (to === UNFILED || to === TAGBOX) return toast('Un dossier ne peut pas aller ici.');
    if (to && subtreeIds(id).includes(to)) return to === id ? undefined : toast('Un dossier ne peut pas aller dans lui-même.');
    if (to === parentOf(b)) return;
    if (nameTaken(b.name, to, b)) return toast('Un classeur porte déjà ce nom à cet endroit.');
    withUndo(to ? `Dossier déplacé dans « ${nameOf(to)} »` : 'Dossier placé au premier niveau', () => { if (to) b.parent = to; else delete b.parent; touch(b); });
    redraw();
  }
  function moveNote(id, from, to) {
    const n = noteById(id); if (!n || to === TAGBOX || to === from) return;
    const src = binderById(from) ? from : '', dst = binderById(to) ? to : '';
    const inSrc = !!src && (n.binders || []).includes(src);
    if (!dst) {   // « Non classé », ou sortie d'un dossier du premier niveau
      if (!inSrc) return toast('Pour le sortir d’un dossier, glisse-le depuis ce dossier.');
      const rest = (n.binders || []).length - 1;
      withUndo(`Retiré de « ${nameOf(src)} »${rest ? ` ; reste dans ${rest} autre${rest > 1 ? 's' : ''}` : ''}`, () => fileNote(n, src, false));
    } else {
      if ((n.binders || []).includes(dst) && !inSrc) return toast('Déjà dans ce dossier.');
      withUndo(`${inSrc ? 'Déplacé' : 'Rangé'} dans « ${nameOf(dst)} »`, () => { fileNote(n, dst, true); if (inSrc) fileNote(n, src, false); });
    }
    redraw();
  }

  /* ---------- Le geste ---------- */
  /** Zone « remonter » : seulement si l'élément est pris dans un dossier. */
  function upBar() {
    const b = d.folder && binderById(d.id), box = d.folder ? (b ? parentOf(b) : '') : d.from, holder = binderById(box);
    if (!holder) return null;
    const up = parentOf(holder), el = document.createElement('div');
    el.className = 'dnd-up'; el.dataset.drop = up;
    el.textContent = up ? `⬆︎ Remonter dans « ${nameOf(up)} »` : d.folder ? '⬆︎ Mettre au premier niveau' : `⬆︎ Sortir de « ${holder.name} »`;
    el.style.top = $('.topbar').offsetHeight + 6 + 'px';
    document.body.appendChild(el);
    return el;
  }
  function start() {
    d.started = true; clearTimeout(d.timer); clearTimeout(d.menu);
    document.body.classList.add('dnd');
    d.el.classList.add('lifting');
    const r = d.el.getBoundingClientRect(), g = d.el.cloneNode(true);
    g.classList.add('dnd-ghost'); g.classList.remove('lifting');
    g.removeAttribute('data-drop'); g.removeAttribute('data-drag-b');
    g.style.width = Math.min(r.width, 260) + 'px';
    document.body.appendChild(g);
    d.ghost = g; d.bar = upBar();
    try { getSelection().removeAllRanges(); } catch (e) { /* ignoré */ }
    d.scroll = setInterval(() => {   // près du haut ou du bas : la page défile
      const top = $('.topbar').offsetHeight + (d.bar ? 90 : 46), dir = d.cy < top && !(d.bar && d.over === d.bar) ? -1 : d.cy > innerHeight - 110 ? 1 : 0;
      if (dir) { window.scrollBy(0, dir * 10); document.body.scrollTop += dir * 10; hover(); }
    }, 30);
  }
  function hover() {
    const at = document.elementFromPoint(d.cx, d.cy);
    let t = at && at.closest('[data-drop]');
    if (t && (t === d.el || d.el.contains(t))) t = null;
    if (t === d.over) return;
    if (d.over) d.over.classList.remove('drop-on');
    d.over = t; if (t) t.classList.add('drop-on');
  }
  function follow() { d.ghost.style.transform = `translate(${d.cx - 30}px, ${d.cy - 24}px)`; hover(); }
  function stop() {
    if (!d) return;
    clearTimeout(d.timer); clearTimeout(d.menu); clearInterval(d.scroll);
    d.el.classList.remove('lifting');
    if (d.over) d.over.classList.remove('drop-on');
    if (d.ghost) d.ghost.remove();
    if (d.bar) d.bar.remove();
    document.body.classList.remove('dnd');
    d = null;
  }

  document.addEventListener('pointerdown', e => {
    stop();
    if ((e.pointerType === 'mouse' && e.button !== 0) || !onPage()) return;
    const t = e.target;
    if (!t.closest || !t.closest('#app') || t.closest('input, button:not([data-drag-b]), .rsw-handle, .rsw-acts, .vp, .vr-togs, .vr-pan, audio')) return;
    const folder = t.closest('[data-drag-b]'), el = folder || t.closest('.cl-li[data-from]');
    if (!el) return;
    d = { el, folder: !!folder, id: folder ? folder.dataset.dragB : el.dataset.id, from: el.dataset.from, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, pid: e.pointerId, lifted: false, started: false };
    d.timer = setTimeout(() => { if (!d) return; d.lifted = true; d.el.classList.add('lifting'); if (navigator.vibrate) navigator.vibrate(10); }, LIFT);
    if (!folder) d.menu = setTimeout(() => stop(), MENU);   // sans bouger : la fenêtre d'options prend la suite (rowswipe.js)
  }, true);

  document.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.pid) return;
    d.cx = e.clientX; d.cy = e.clientY;
    if (!d.started) {
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (Math.hypot(dx, dy) < 7) return;
      if (e.pointerType === 'mouse') {
        if (!d.lifted && !d.folder && d.el.querySelector('.rsw:not(.noswipe)') && dx < 0 && Math.abs(dx) > 1.5 * Math.abs(dy)) return stop();   // glissement vers la gauche : options de la ligne
      } else if (!d.lifted) return stop();   // défilement, ou glissement ordinaire
      start();
    }
    e.preventDefault();
    follow();
  }, true);

  document.addEventListener('pointerup', e => {
    if (!d || e.pointerId !== d.pid) return;
    if (!d.started) return stop();
    const { over, folder, id, from } = d;
    const to = over ? over.dataset.drop : null;
    stop();
    mute = window.dndUntil = Date.now() + 400;   // le relâchement ne doit ni ouvrir, ni changer de rubrique
    if (to === null) return;
    if (folder) moveFolder(id, to); else moveNote(id, from, to);
  }, true);
  document.addEventListener('pointercancel', stop, true);
  window.addEventListener('hashchange', stop);
  document.addEventListener('touchmove', e => { if (d && (d.lifted || d.started) && e.cancelable) e.preventDefault(); }, { capture: true, passive: false });   // soulevé : la page ne défile pas
  document.addEventListener('dragstart', e => { if (onPage() && e.target.closest && e.target.closest('#app')) e.preventDefault(); });   // pas de glissement natif des liens
  document.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest('[data-drag-b]')) e.preventDefault(); });
  document.addEventListener('click', e => { if (Date.now() < mute && e.target.closest('#app')) { e.preventDefault(); e.stopPropagation(); } }, true);
})();
