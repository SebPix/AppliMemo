/* Check-liste : lignes compactes en 1, 2 ou 3 colonnes, blocs de texte cochables, mode « déplacer ».
 * Sert aux check-listes, aux listes types et aux check-listes insérées dans une liste. */
'use strict';

/** Éléments comptés d'une check-liste : les lignes, et les blocs de texte qui ont un contenu (chacun est cochable). */
const clReal = items => items.filter(i => !i.blk || (i.t || '').trim());

/* ---------- Fenêtre centrale sur fond flou (texte complet d'une ligne) ---------- */
function closePop() { const p = $('#pop'); p.hidden = true; p.innerHTML = ''; }
$('#pop').addEventListener('click', e => { if (!e.target.closest('.pop-tools') && !e.target.closest('textarea')) closePop(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#pop').hidden) closePop(); });
function linePop(it, { onEdit, onDelete }) {
  const p = $('#pop');
  p.innerHTML = `<div class="pop-card"><div class="pop-text">${esc(it.t)}</div>
    <div class="pop-tools"><button data-e aria-label="Modifier">✎ Modifier</button><button data-d aria-label="Supprimer">🗑</button></div></div>`;
  p.hidden = false;
  $('[data-d]', p).onclick = ev => { ev.stopPropagation(); closePop(); onDelete(); };
  $('[data-e]', p).onclick = ev => {
    ev.stopPropagation();   // le bouton est retiré du DOM ci-dessous : sans ça, le clic fermerait la fenêtre
    $('.pop-text', p).outerHTML = `<textarea class="pop-edit" rows="3">${esc(it.t)}</textarea>`;
    const ta = $('textarea', p); ta.focus(); ta.select();
    $('.pop-tools', p).innerHTML = '<button data-ok class="btn-gold">OK</button>';
    $('[data-ok]', p).onclick = ev => { ev.stopPropagation(); const v = ta.value.trim(); closePop(); if (v) onEdit(v); };
  };
}

/* ---------- Check-liste : lignes compactes en 1, 2 ou 3 colonnes (20 lignes minimum par colonne) ---------- */
const CL_ROWS = 20;
function bodyChecklist(box, n) {
  const items = n.data.items;
  let moveMode = false;          // mode « déplacer » : chaque élément se glisse à une autre position
  const closedBlk = new Set();   // blocs de texte repliés (affichage uniquement) : dépliés par défaut, la fenêtre s'étire avec le texte
  const real = () => clReal(items);   // lignes + blocs de texte non vides : tous sont cochables
  const resize = ta => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  /** Compteur et barre de progression (sans redessiner : la saisie en cours ne doit pas être interrompue). */
  const updateBar = () => {
    const its = real(), done = its.filter(i => i.done).length;
    const m = $('.cl-bar .meta', box), bar = $('.bar > i', box);
    if (m) m.textContent = `${done}/${its.length}`;
    if (bar) bar.style.width = (its.length ? Math.round(100 * done / its.length) : 0) + '%';
  };
  const draw = () => {
    const cols = n.data.cols || 2;
    const its = real(), done = its.filter(i => i.done).length, allDone = its.length > 0 && done === its.length;
    // répartition de gauche à droite : on remplit chaque ligne avant de passer à la suivante ; un bloc occupe une ligne entière
    let col = 0, rowsUsed = 0;
    items.forEach(i => { if (i.blk) { if (col) rowsUsed++; col = 0; rowsUsed++; } else if (++col === cols) { col = 0; rowsUsed++; } });
    // page de check-liste : au moins CL_ROWS lignes (lignes vides cliquables) ; déployée dans une liste (n.fit) : hauteur = contenu, on complète seulement la dernière ligne
    const empties = n.fit ? (col ? cols - col : 0) : (col ? cols - col : 0) + Math.max(0, Math.max(CL_ROWS, rowsUsed + 1) - rowsUsed - (col ? 1 : 0)) * cols;
    box.innerHTML = `<button type="button" class="add-many" id="c-add"><span class="plus-box">＋</span><span class="grow"><strong>Ajouter un ou plusieurs éléments</strong></span></button>
      <div class="cl-bar"><span class="meta grow">${done}/${its.length}</span>
        <span class="seg" role="group" aria-label="Colonnes">${[1, 2, 3].map(c => `<button data-cols="${c}" class="${c === cols ? 'on' : ''}" aria-label="${c} colonne${c > 1 ? 's' : ''}">${c}</button>`).join('')}</span>
        ${n.fit ? '<button class="mini" id="c-blk" title="Ajouter un bloc de texte">＋ Bloc</button>' : ''}
        ${items.length ? `<button class="mini ${moveMode ? 'on blink' : ''}" id="c-move" title="Déplacer les éléments" aria-pressed="${moveMode}">✥</button>` : ''}
        ${its.length ? `<label class="cl-all" title="Tout sélectionner / désélectionner"><input type="checkbox" id="c-all" ${allDone ? 'checked' : ''} aria-label="Tout cocher ou décocher"></label>` : ''}</div>
      <div class="bar" style="margin:4px 0 8px"><i style="width:${its.length ? Math.round(100 * done / its.length) : 0}%"></i></div>
      <div class="cl-grid ${moveMode ? 'moving' : ''}" style="--cols:${cols}">${items.map(i => i.blk
        ? `<div class="cl-row blk ${i.done ? 'done' : ''}" data-id="${i.id}"><input type="checkbox" class="blk-ck" ${i.done ? 'checked' : ''} ${(i.t || '').trim() ? '' : 'hidden'} aria-label="Coché">
            <button class="blk-tg" data-tg aria-label="Déplier / replier">${closedBlk.has(i.id) ? '▸' : '▾'}</button>
            <textarea class="blk-t ${closedBlk.has(i.id) ? 'collapsed' : ''}" rows="1" placeholder="Bloc de texte…" aria-label="Bloc de texte">${esc(i.t)}</textarea>
            ${closedBlk.has(i.id) ? '' : '<button class="blk-del mini" data-bdel aria-label="Supprimer le bloc">🗑</button>'}</div>`
        : `<div class="cl-row ${i.done ? 'done' : ''}" data-id="${i.id}"><input type="checkbox" ${i.done ? 'checked' : ''} aria-label="Coché"><span class="cl-t">${esc(i.t)}</span></div>`).join('')}${
        Array.from({ length: empties }, () => '<div class="cl-empty" data-empty aria-label="Ligne vide : ajouter un bloc de texte"></div>').join('')}</div>`;
    $$('[data-cols]', box).forEach(b => (b.onclick = () => { n.data.cols = +b.dataset.cols; touch(n); save(); draw(); }));
    $$('.cl-row:not(.blk)', box).forEach(el => {
      const it = items.find(x => x.id === el.dataset.id);
      $('input[type=checkbox]', el).onchange = e => { it.done = e.target.checked; touch(n); save(); draw(); };
      $('.cl-t', el).onclick = () => linePop(it, {
        onEdit: v => { it.t = v; touch(n); save(); draw(); },
        onDelete: () => withUndo('Ligne supprimée', () => { items.splice(items.indexOf(it), 1); touch(n); draw(); }),
      });
    });
    // blocs de texte : déployés par défaut (la fenêtre s'étire à chaque retour à la ligne) ; flèche = replier (première ligne seulement) / déplier.
    // La case à cocher apparaît à la validation, quand on sort du bloc : coché, le texte est barré.
    $$('.cl-row.blk', box).forEach(el => {
      const it = items.find(x => x.id === el.dataset.id), ta = $('textarea', el), ck = $('.blk-ck', el);
      if (!closedBlk.has(it.id)) resize(ta);
      ta.oninput = () => { it.t = ta.value; touch(n); save(); if (!closedBlk.has(it.id)) resize(ta); };
      ta.onblur = () => {
        if (!it.t.trim() && items.includes(it)) { items.splice(items.indexOf(it), 1); touch(n); save(); draw(); }   // un bloc laissé vide disparaît
        else { ck.hidden = !it.t.trim(); updateBar(); }                                                             // validé : la case apparaît
      };
      ck.onchange = () => { it.done = ck.checked; el.classList.toggle('done', it.done); touch(n); save(); draw(); };
      $('[data-tg]', el).onclick = () => { closedBlk.has(it.id) ? closedBlk.delete(it.id) : closedBlk.add(it.id); draw(); if (!closedBlk.has(it.id)) { const t2 = $(`.cl-row[data-id="${it.id}"] textarea`, box); t2.focus(); } };
      const del = $('[data-bdel]', el);
      if (del) del.onclick = () => withUndo('Bloc supprimé', () => { items.splice(items.indexOf(it), 1); touch(n); draw(); });
    });
    // clic sur une ligne vide : un bloc de texte pleine largeur est créé (à la suite), les autres éléments se réagencent
    $$('[data-empty]', box).forEach(el => (el.onclick = () => {
      const b = { id: uid(), t: '', done: false, blk: true };
      items.push(b); touch(n); save(); draw();   // créé déployé
      const ta = $(`.cl-row[data-id="${b.id}"] textarea`, box); if (ta) ta.focus();
    }));
    $('#c-add', box).onclick = () => openSheet(`<h3>Ajouter un ou plusieurs éléments</h3><p class="meta">Une ligne de texte = un élément de la liste.</p>
      <textarea id="cp" rows="10"></textarea><div class="row" style="margin-top:12px"><button class="grow" data-no>Annuler</button><button class="grow btn-gold" data-ok>Ajouter</button></div>`, c => {
      $('[data-no]', c).onclick = closeSheet;
      $('[data-ok]', c).onclick = () => {
        const lines = $('#cp', c).value.split('\n').map(l => l.replace(/^\s*(?:[-*•☐☑]|\[[ xX]?\])\s*/, '').trim()).filter(Boolean);
        lines.forEach(t => items.push({ id: uid(), t, done: false }));
        if (lines.length) { touch(n); save(); draw(); } closeSheet(); toast(`${lines.length} élément${lines.length > 1 ? 's' : ''} ajouté${lines.length > 1 ? 's' : ''}.`);
      };
    });
    const all = $('#c-all', box); if (all) all.onchange = () => { real().forEach(i => (i.done = all.checked)); touch(n); save(); draw(); };
    const addBlk = $('#c-blk', box);
    if (addBlk) addBlk.onclick = () => { const b = { id: uid(), t: '', done: false, blk: true }; items.push(b); touch(n); save(); draw(); const t2 = $(`.cl-row[data-id="${b.id}"] textarea`, box); if (t2) t2.focus(); };
    const mv = $('#c-move', box); if (mv) mv.onclick = () => { moveMode = !moveMode; draw(); };
    if (moveMode) bindDrag();
  };

  /* Mode déplacer : on touche un élément et on le glisse vers une autre position (il se place avant la cible, ou en fin de liste sur une ligne vide). */
  function bindDrag() {
    const grid = $('.cl-grid', box);
    grid.onpointerdown = e => {
      const el = e.target.closest('.cl-row'); if (!el || !grid.contains(el)) return;
      e.preventDefault();
      const it = items.find(x => x.id === el.dataset.id); if (!it) return;
      const r0 = el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
      el.classList.add('lifting'); try { el.setPointerCapture(e.pointerId); } catch (_) {}
      let target = null, before = true;
      const clear = () => $$('.drop-before, .drop-after', grid).forEach(x => x.classList.remove('drop-before', 'drop-after'));
      const move = ev => {
        el.style.transform = `translate(${ev.clientX - x0}px, ${ev.clientY - y0}px)`;
        clear(); target = null;
        const under = document.elementsFromPoint(ev.clientX, ev.clientY).find(x => x !== el && x.matches && x.matches('.cl-row, .cl-empty') && grid.contains(x));
        if (!under) return;
        target = under;
        if (under.matches('.cl-empty')) { under.classList.add('drop-before'); return; }
        const r = under.getBoundingClientRect(), cols = n.data.cols || 2;
        before = (cols === 1 || under.classList.contains('blk')) ? ev.clientY < r.top + r.height / 2 : ev.clientX < r.left + r.width / 2;
        under.classList.add(before ? 'drop-before' : 'drop-after');
      };
      const up = () => {
        grid.removeEventListener('pointermove', move); grid.removeEventListener('pointerup', up); grid.removeEventListener('pointercancel', up);
        el.classList.remove('lifting'); el.style.transform = ''; clear();
        if (target) {
          items.splice(items.indexOf(it), 1);
          if (target.matches('.cl-empty')) items.push(it);
          else { const t = items.find(x => x.id === target.dataset.id); items.splice(t ? items.indexOf(t) + (before ? 0 : 1) : items.length, 0, it); }
          touch(n); save();
        }
        draw();
      };
      grid.addEventListener('pointermove', move); grid.addEventListener('pointerup', up); grid.addEventListener('pointercancel', up);
    };
  }
  draw();
}
