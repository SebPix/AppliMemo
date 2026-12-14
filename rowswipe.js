/* Glisser une ligne de document vers la gauche : révèle dessous une rangée d'icônes (une seule ligne, défilante au besoin).
 * Sous la ligne (de droite à gauche) : supprimer · renommer · classer · télécharger. Appui d'une seconde sur la ligne : fenêtre centrale avec toutes les options
 * (dont partager, dupliquer, raccourcis #, durée de conservation, Google Agenda, protection).
 * Une seule ligne peut être ouverte à la fois : en glisser une autre referme la précédente.
 * Balisage : voir rowWrap() (notes.js) → <div class="rsw" data-nid><a class="lrow">…</a></div> ; la rangée d’icônes est créée à la première ouverture.
 * Page Calendrier : mêmes gestes avec <div class="rsw" data-ev> (options des évènements : voir calendrier.js). */
'use strict';
/** Toutes les options d'un document : [clé, icône, libellé]. */
const RSW_FULL = n => ({
  name: ['name', '✎', 'Renommer'],
  file: ['file', '📁', 'Classer'],
  dl: ['dl', '⬇️', 'Télécharger'],
  share: ['share', '📤', 'Partager'],
  dup: ['dup', '⧉', 'Dupliquer'],
  tag: ['tag', '#️⃣', 'Raccourcis (#)'],
  keep: ['keep', KEEP[keepOf(n)].icon, 'Durée de conservation'],
  cal: ['cal', n.cal ? '📆✓' : '📆', 'Google Agenda'],
  prot: ['prot', '🔐', n.lock ? 'Protection' : 'Protéger par mot de passe'],
  del: ['del', '🗑', 'Supprimer'],
});
/** Sous la ligne glissée : l'essentiel (de gauche à droite : télécharger · classer · renommer · supprimer). */
const RSW_ACTS = n => { const f = RSW_FULL(n); return [f.dl, f.file, f.name, f.del]; };
/** Appui d'une seconde sur la ligne : fenêtre avec toutes les options. */
function rowMenu(id) {
  const n = noteById(id); if (!n) return;
  const f = RSW_FULL(n), list = [f.name, f.file, f.dl, f.share, ...(n.type === 'voice' ? [] : [f.dup]), f.tag, f.keep, f.cal, f.prot, f.del];
  openSheet(`<h3>${noteIcon(n)} ${esc(noteTitle(n))}</h3><div class="btn-list">${list.map(([a, ic, label]) =>
    `<button type="button" class="keepopt" data-a="${a}" ${a === 'del' ? 'style="color:var(--red)"' : ''}><span class="ko-ic">${ic}</span><span class="grow"><strong>${label}</strong></span></button>`).join('')}</div>`, c =>
    $$('[data-a]', c).forEach(b => (b.onclick = () => { closeSheet(); rowAction(b.dataset.a, id); })));
}
function rowAction(a, id) {
  const n = noteById(id); if (!n) return;
  if (a === 'del') confirmSheet(`Supprimer « ${noteTitle(n)} » ?`, 'Supprimer', () => { withUndo('Supprimé', () => kill(n)); render(); });
  else if (a === 'dup') { cloneNote(n); save(); toast('Élément dupliqué.'); render(); }
  else if (a === 'name') renameDoc(n);
  else if (a === 'tag') tagsSheet([n], render);
  else if (a === 'share') shareNote(n);
  else if (a === 'dl') downloadNote(n);
  else if (a === 'file') fileSheet([n], render);
  else if (a === 'cal') Gcal.noteSheet(n, render);
  else if (a === 'keep') keepSheet(n, render);
  else if (a === 'prot') { if (n.lock) protectionSheet(n); else protectNote(n); }
}
(() => {
  let openRow = null, g = null, mute = 0, lpT = 0;   // ligne ouverte · geste en cours · fin de la période où un clic est ignoré
  const rowOf = el => (el && el.closest ? el.closest('.rsw') : null);
  const face = r => r.querySelector(':scope > a, :scope > label, :scope > .vrow, :scope > .cal-ev, :scope > .cal-tile');
  function strip(r) {
    let s = r.querySelector(':scope > .rsw-acts'); if (s) return s;
    const ev = r.dataset.ev, n = ev ? null : noteById(r.dataset.nid);
    const acts = ev ? calRowActs(ev) : n && RSW_ACTS(n); if (!acts) return null;
    s = document.createElement('div'); s.className = 'rsw-acts';
    s.innerHTML = acts.map(([a, ic, label]) => (a === '|' ? '<i class="rsw-sep" aria-hidden="true"></i>'
      : `<button type="button" data-a="${a}" aria-label="${esc(label)}" title="${esc(label)}">${ic}</button>`)).join('') + '<button type="button" class="rsw-close" data-a="close" aria-label="Refermer les options" title="Refermer">›</button>';
    s.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'close') close(r); else if (ev) calAction(b.dataset.a, ev); else rowAction(b.dataset.a, r.dataset.nid); };
    r.insertBefore(s, face(r));
    return s;
  }
  /** Largeur révélée : toute la rangée si elle tient, sinon on laisse un bout de la ligne visible et la rangée défile. */
  function reveal(r) {
    const s = strip(r); if (!s) return 0;
    s.hidden = false; s.style.width = 'auto'; s.style.visibility = 'hidden';
    const w = Math.min(s.scrollWidth, Math.max(120, r.clientWidth - Math.max(120, r.clientWidth * .38)));   // la gauche du texte reste lisible
    s.style.width = w + 'px'; s.style.visibility = '';
    return w;
  }
  /** La ligne ne bouge pas : sa partie droite est rognée de |x| px (fondu sur ~6 caractères, voir styles.css « .rsw > .cut »). */
  const setX = (r, x, anim) => {
    const f = face(r); f.style.transition = anim ? '--cut .18s ease' : 'none';
    clearTimeout(r._cutT);
    if (x) { f.classList.add('cut'); f.style.setProperty('--cut', -x + 'px'); }
    else { f.style.setProperty('--cut', '0px'); r._cutT = setTimeout(() => { if (!r.classList.contains('open') && !r.classList.contains('drag')) f.classList.remove('cut'); }, anim ? 220 : 0); }
  };
  function close(r) {
    if (!r) return;
    setX(r, 0, true); r.classList.remove('open');
    const s = r.querySelector(':scope > .rsw-acts'); if (s) setTimeout(() => { if (!r.classList.contains('open') && !r.classList.contains('drag')) s.hidden = true; }, 200);
    if (openRow === r) openRow = null;
  }
  function open(r, w) {
    if (openRow && openRow !== r) close(openRow);   // un glissement en remplace un autre
    const s = strip(r); s.hidden = false;
    setX(r, -w, true); r.classList.add('open'); openRow = r;
    s.scrollLeft = s.scrollWidth;   // « Supprimer » (tout à droite) d'abord visible
  }
  document.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const r = rowOf(e.target);
    if (openRow && (!openRow.isConnected)) openRow = null;
    if (openRow && r !== openRow && !e.target.closest('.sheet-card, #sheet')) close(openRow);   // toucher ailleurs referme
    g = null;
    if (!r || !face(r) || !face(r).contains(e.target) || e.target.closest('input, textarea, select, audio, .vp, .vr-togs, .vr-pan')) return;
    clearTimeout(lpT);
    lpT = setTimeout(() => { if (!g || g.mode || g.r !== r) return; g = null; mute = Date.now() + 800; if (openRow) close(openRow); if (r.dataset.ev) calMenu(r.dataset.ev); else rowMenu(r.dataset.nid); }, 1000);   // appui d'une seconde : toutes les options
    g = { r, x: e.clientX, y: e.clientY, id: e.pointerId, mode: '', base: r.classList.contains('open') ? -(r.querySelector(':scope > .rsw-acts') || { offsetWidth: 0 }).offsetWidth : 0, w: 0 };
  }, true);
  document.addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.id) return;
    if (document.body.classList.contains('dnd')) { clearTimeout(lpT); g = null; return; }   // l'élément est en train d'être déposé ailleurs (glisser.js)
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (Math.hypot(dx, dy) > 8) clearTimeout(lpT);
    if (!g.mode) {
      if (g.r.classList.contains('noswipe')) { if (Math.hypot(dx, dy) > 8) g = null; return; }   // tuile : appui long seulement
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { g = null; return; }   // défilement vertical : on laisse faire
      if (Math.abs(dx) < 8 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
      if (dx > 0 && !g.base) { g = null; return; }   // vers la droite sur une ligne fermée : rien
      g.mode = 'drag'; g.w = reveal(g.r); if (!g.w) { g = null; return; }
      if (openRow && openRow !== g.r) close(openRow);
      g.r.classList.add('drag'); const s = strip(g.r); s.hidden = false;
      try { face(g.r).setPointerCapture(g.id); } catch (x) { /* ignoré */ }
    }
    g.cur = Math.max(-g.w, Math.min(0, g.base + dx));
    setX(g.r, g.cur, false);
  }, true);
  const end = e => {
    clearTimeout(lpT);
    if (!g || e.pointerId !== g.id) return;
    const { r, mode, w, cur } = g; g = null;
    if (mode !== 'drag') return;
    r.classList.remove('drag'); mute = Date.now() + 350;   // le relâchement ne doit pas ouvrir la note
    if (e.type === 'pointerup' && cur < -w / 3) open(r, w); else close(r);
  };
  document.addEventListener('pointerup', end, true);
  document.addEventListener('pointercancel', end, true);
  document.addEventListener('contextmenu', e => { if (rowOf(e.target)) e.preventDefault(); });   // appui long : pas de menu du navigateur
  const toggle = r => { if (r.classList.contains('open')) close(r); else { const w = reveal(r); if (w) open(r, w); } };
  document.addEventListener('keydown', e => { const h = e.target.closest && e.target.closest('.rsw-handle'); if (h && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(rowOf(h)); } });
  // un clic sur une ligne ouverte la referme (sans ouvrir la note) ; un clic issu d'un glissement est ignoré
  document.addEventListener('click', e => {
    const r = rowOf(e.target);
    const h = e.target.closest && e.target.closest('.rsw-handle');
    if (h && r) { e.preventDefault(); e.stopPropagation(); if (Date.now() >= mute) toggle(r); return; }   // flèche : déroule / referme les options
    if (Date.now() < mute || (r && r.classList.contains('open') && face(r).contains(e.target))) {
      e.preventDefault(); e.stopPropagation();
      if (r && r.classList.contains('open') && Date.now() >= mute) close(r);
    }
  }, true);
  window.addEventListener('hashchange', () => { openRow = null; });
})();
