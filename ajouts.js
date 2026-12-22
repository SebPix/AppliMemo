/* « Ajouts » : éléments insérés dans un texte (mémo, écriture, textes et blocs d'une liste). Deuxième onglet de la bande du haut.
 *   puces à cocher · listing · lien web          (ligne 1)
 *   vocal · fenêtre déroulante · raccourcis (#)  (ligne 2)
 * Tout est stocké dans le html du texte (valeurs autorisées : voir core.js) :
 *   puce     <div data-ck="0|1" [data-strike="0"] [data-del="1"] [data-box="1|3|4"] [data-col="1…7"] [data-cols="2|3"] [data-cut="roll|hover"]>texte</div>
 *            data-cols : liste de puces sur 2 ou 3 colonnes. data-cut : ligne trop longue coupée, à dérouler (▾) ou à voir au survol / à l'appui
 *            (sans data-cut : elle passe à la ligne).
 *   fenêtre  <div data-fold="1" [data-bg="1…8"] [data-shut="1"]><div>lignes…</div></div>
 *   vocal    <span data-voc="<id du son>" data-dur="s">nom</span>        lien  <a href="https://…">titre</a>
 *   listing  <span data-ls="1">＋ listing</span> : bouton qui reste dans le texte ; un toucher ouvre la fenêtre « Listing » : les éléments saisis s'ajoutent sous sa ligne.
 *   date     <span data-dt="1">📅</span> : bouton provisoire ; un toucher le remplace par la date du jour, un appui long ouvre un calendrier (la date choisie remplace le bouton). Ensuite, c'est du texte.
 * L'état déplié / replié affiché (classe « shut ») ne vaut que pour la page en cours ; data-shut = état à l'ouverture. */
'use strict';

const Ajouts = (() => {
  const BTN = {
    check: ['☑', 'Puces à cocher'], listing: ['≣', 'Listing'], link: ['🔗', 'Lien web'],
    voice: ['🎙️', 'Vocal'], fold: ['▤', 'Fenêtre déroulante'], tags: ['#', 'Raccourcis'], date: ['📅', 'Date'],
  };
  const ROWS = [['check', 'listing', 'link'], ['voice', 'fold', 'tags', 'date']];
  const PUCE_COLORS = ['#555', '#d32f2f', '#ef6c00', '#b8860b', '#2e7d32', '#1565c0', '#6a1b9a', '#757575'];   // index = data-col (0 : par défaut)
  const FOLD_COLORS = ['transparent', '#fff3b0', '#ffd9b3', '#ffd0d8', '#e8d5f7', '#cfe2ff', '#c9f0ee', '#d4f2c8', '#e3e3e3'];   // index = data-bg
  const LONG = 1000;   // appui long (ms)

  /* ---------- Où écrire : dernière position du curseur dans un texte de la page ---------- */
  let cur = null;
  /** Sélection en plusieurs morceaux séparés (Firefox, Ctrl + glisser) : le morceau qui vient en dernier dans le texte, sinon null. */
  function multiOf(s) {
    if (s.rangeCount < 2) return null;
    let last = s.getRangeAt(0);
    for (let i = 1; i < s.rangeCount; i++) if (s.getRangeAt(i).compareBoundaryPoints(Range.END_TO_END, last) > 0) last = s.getRangeAt(i);
    return last.cloneRange();
  }
  document.addEventListener('selectionchange', () => {
    const s = getSelection(); if (!s.rangeCount) return;
    const r = s.getRangeAt(0), n = r.commonAncestorContainer, el = n.nodeType === 1 ? n : n.parentElement, ed = el && el.closest('#app .rte');
    if (ed) cur = { ed, range: r.cloneRange(), multi: multiOf(s) };
  });
  /** { ed, range, none } ; sans curseur : à la fin du premier texte de la page (none). */
  function context() {
    const s = getSelection();   // la sélection en place prime : « cur » peut avoir un temps de retard
    if (s.rangeCount) { const r = s.getRangeAt(0), n = r.commonAncestorContainer, ed = (n.nodeType === 1 ? n : n.parentElement).closest('#app .rte'); if (ed) cur = { ed, range: r.cloneRange(), multi: multiOf(s) }; }
    if (cur && cur.ed.isConnected && cur.ed.contains(cur.range.startContainer) && cur.ed.contains(cur.range.endContainer)) return { ed: cur.ed, range: cur.range.cloneRange(), multi: cur.multi };
    const ed = $('#app .rte'); if (!ed) return null;
    const range = document.createRange(); range.selectNodeContents(ed); range.collapse(false);
    return { ed, range, none: true };
  }

  /* ---------- Lignes d'un texte ---------- */
  const isBlock = n => n.nodeType === 1 && /^(DIV|P|UL|OL)$/.test(n.tagName);
  const emptyLine = () => { const d = document.createElement('div'); d.appendChild(document.createElement('br')); return d; };
  const isEmptyLine = el => el.tagName === 'DIV' && !el.textContent.trim() && !el.querySelector('[data-voc], [data-dt], [data-ls], [data-fold], [data-ck]') && !el.hasAttribute('data-ck') && !el.hasAttribute('data-fold');
  /** Fenêtre déroulante qui contient ce point, sinon le texte lui-même. */
  const boxOf = (node, ed) => { const el = node.nodeType === 1 ? node : node.parentElement, f = el && el.closest('[data-fold]'); return f && ed.contains(f) ? f : ed; };
  /** Met le contenu d'un conteneur en lignes <div> (même texte brut : une ligne par bloc ou par <br>). */
  function toLines(box) {
    let line = null;
    [...box.childNodes].forEach(nd => {
      if (isBlock(nd)) { line = null; return; }
      if (nd.nodeType === 3 && !nd.textContent) return nd.remove();
      if (!line) { line = document.createElement('div'); box.insertBefore(line, nd); }
      if (nd.nodeName === 'BR') { if (line.childNodes.length) nd.remove(); else line.appendChild(nd); line = null; return; }
      line.appendChild(nd);
    });
    if (!box.firstChild) box.appendChild(emptyLine());
  }
  /** Lignes touchées par la sélection (elles sont créées au besoin) : [première, …, dernière]. */
  function linesOf(ctx) {
    const box = boxOf(ctx.range.startContainer, ctx.ed);
    if (ctx.none) { toLines(box); return [box.lastElementChild]; }
    const mark = at => { const m = document.createElement('i'), r = ctx.range.cloneRange(); r.collapse(at); r.insertNode(m); return m; };
    const end = mark(false), start = mark(true);
    toLines(box);
    const lineAt = m => [...box.children].find(c => c === m || c.contains(m));
    const a = lineAt(start), b = lineAt(end) || a;
    start.remove(); end.remove();
    const all = [...box.children], i = all.indexOf(a), out = all.slice(i, Math.max(i, all.indexOf(b)) + 1);
    out.forEach(l => { l.normalize(); if (!l.firstChild) l.appendChild(document.createElement('br')); });
    return out;
  }
  function setCaret(ed, el) {
    ed.focus({ preventScroll: true });
    const r = document.createRange(), last = el.lastChild;
    if (last && last.nodeName === 'BR') r.setStartBefore(last); else { r.selectNodeContents(el); r.collapse(false); }
    r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  /** Signale la modification (la page enregistre son texte) et en fait une étape d'« annuler ». */
  function fire(ed) { decorate(ed); ed.dispatchEvent(new Event('input', { bubbles: true })); Hist.commit(); }
  /** Pose des blocs à la ligne du curseur (à sa place si elle est vide, sinon dessous). */
  function putBlocks(ctx, blocks) {
    const line = linesOf(ctx).pop();
    if (isEmptyLine(line)) line.replaceWith(...blocks); else line.after(...blocks);
    return blocks[blocks.length - 1];
  }
  /** Pose un élément dans la ligne, à la place de la sélection. */
  function putInline(ctx, node) {
    let r = ctx.range;
    if (ctx.none) { const line = linesOf(ctx)[0]; r = document.createRange(); r.selectNodeContents(line); if (isEmptyLine(line)) line.textContent = ''; r.selectNodeContents(line); r.collapse(false); }
    const el = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement, inside = el.closest('a, [data-voc]');
    if (inside && ctx.ed.contains(inside)) { r = document.createRange(); r.setStartAfter(inside); r.collapse(true); }
    else r.deleteContents();
    const space = document.createTextNode(' ');
    r.insertNode(space); r.insertNode(node);
    const after = document.createRange(); after.setStartAfter(space); after.collapse(true);
    ctx.ed.focus({ preventScroll: true });
    const s = getSelection(); s.removeAllRanges(); s.addRange(after);
  }

  /* ---------- Lignes coupées (puces « dérouler » / « survol ») ---------- */
  let measuring = 0;
  /** Repère (classe « cut ») les puces dont le texte ne tient pas sur la ligne. */
  function measure() {
    measuring = 0;
    $$('#app .rte [data-ck]').forEach(el => {
      if (!el.hasAttribute('data-cut')) return el.classList.remove('cut', 'open', 'editing');
      if (el.classList.contains('open') || el.classList.contains('editing')) return;
      el.classList.remove('cut');
      if (el.scrollWidth > el.clientWidth + 1) el.classList.add('cut');
    });
  }
  const measureSoon = () => { if (!measuring) measuring = setTimeout(measure, 0); };
  window.addEventListener('resize', measureSoon);
  /** La ligne où l'on écrit s'affiche en entier. */
  function syncEditing() {
    const s = getSelection(), n = s.rangeCount && s.anchorNode, el = n && (n.nodeType === 1 ? n : n.parentElement), ed = el && el.closest('#app .rte');
    const ck = ed && document.activeElement === ed ? el.closest('[data-ck][data-cut]') : null;
    $$('#app .rte [data-ck].editing').forEach(x => { if (x !== ck) { x.classList.remove('editing'); measureSoon(); } });
    if (ck) { ck.classList.add('editing'); ck.classList.remove('open'); hideTip(); }
  }
  document.addEventListener('selectionchange', syncEditing);
  $('#app').addEventListener('focusout', () => setTimeout(syncEditing, 0));
  /* Survol à la souris : le texte entier dans une bulle. */
  let tip = null;
  function hideTip() { if (tip) { tip.remove(); tip = null; } }
  function showTip(ck) {
    hideTip();
    tip = document.createElement('div'); tip.className = 'ck-tip'; tip.setAttribute('role', 'tooltip');
    ck.childNodes.forEach(x => tip.appendChild(x.cloneNode(true)));
    document.body.appendChild(tip);
    const r = ck.getBoundingClientRect(), h = tip.offsetHeight, w = tip.offsetWidth;
    tip.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
    tip.style.top = (r.bottom + 4 + h < innerHeight ? r.bottom + 4 : Math.max(8, r.top - h - 4)) + 'px';
  }
  const hoverable = t => t && t.closest && t.closest('#app .rte [data-ck][data-cut="hover"].cut:not(.editing)');
  document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const ck = hoverable(e.target); if (ck) showTip(ck); });
  document.addEventListener('pointerout', e => { if (e.pointerType === 'mouse' && hoverable(e.target) && hoverable(e.target) !== hoverable(e.relatedTarget)) hideTip(); });
  document.addEventListener('pointerdown', hideTip, true);
  window.addEventListener('scroll', hideTip, true);
  window.addEventListener('hashchange', hideTip);

  /* ---------- Présentation (ce qui n'est pas enregistré) ---------- */
  /** Début de rangée (.rs) des puces en colonnes : une rangée de 2 ou 3 puces qui se suivent ; une autre colonnade ou une autre ligne la recommence. Présentation seulement. */
  function rowStarts(ed) {
    [ed, ...$$('[data-fold]', ed)].forEach(box => {
      let n = 0, cols = '';
      [...box.children].forEach(el => {
        const k = el.hasAttribute('data-ck') && el.getAttribute('data-cols');
        if (!k) { n = 0; cols = ''; el.classList.remove('rs'); return; }
        if (k !== cols) { cols = k; n = 0; }
        el.classList.toggle('rs', n % +k === 0); n++;
      });
    });
  }
  function decorate(ed) {
    measureSoon();
    rowStarts(ed);
    Rich.tintBullets(ed);
    $$('[data-voc], [data-dt], [data-ls]', ed).forEach(v => { if (v.getAttribute('contenteditable') !== 'false') v.setAttribute('contenteditable', 'false'); });
    $$('[data-fold]', ed).forEach(f => {
      if (!f.classList.contains('dec')) { f.classList.add('dec'); f.classList.toggle('shut', f.hasAttribute('data-shut')); }
      if (f.classList.contains('shut')) f.setAttribute('contenteditable', 'false'); else f.removeAttribute('contenteditable');
      f.classList.toggle('blank', !f.textContent.trim());
    });
    if (ed.lastElementChild && ed.lastElementChild === ed.lastChild && ed.lastChild.hasAttribute('data-fold')) ed.appendChild(emptyLine());   // pour pouvoir écrire dessous
  }
  new MutationObserver(() => $$('#app .rte').forEach(decorate)).observe($('#app'), { childList: true, subtree: true });
  $('#app').addEventListener('input', e => { const ed = e.target.closest && e.target.closest('.rte'); if (ed) { $$('[data-fold]', ed).forEach(f => f.classList.toggle('blank', !f.textContent.trim())); Rich.tintBullets(ed); measureSoon(); hideTip(); } });

  /* ---------- Entrée sur une puce : puce suivante (décochée) ; sur une puce vide : fin de la liste ---------- */
  const caretEl = () => { const s = getSelection(), n = s.rangeCount && s.anchorNode; return n ? (n.nodeType === 1 ? n : n.parentElement) : null; };
  function stripPuce(el) {
    const col = +el.getAttribute('data-col');
    ['data-ck', 'data-strike', 'data-del', 'data-box', 'data-col', 'data-cols', 'data-cut'].forEach(a => el.removeAttribute(a));
    if (col) el.style.color = Rich.lineColor(col);   // le texte garde sa couleur
  }
  /** Une puce ajoutée à la suite d'une liste en prend les colonnes et le traitement des lignes coupées. */
  function joinList(el) {
    const p = el.previousElementSibling; if (!p || !p.hasAttribute('data-ck')) return;
    ['data-cols', 'data-cut'].forEach(a => { if (p.hasAttribute(a)) el.setAttribute(a, p.getAttribute(a)); });
  }
  /** Entrée dans une ligne d'une fenêtre déroulante : la suite de la ligne passe dans une nouvelle ligne, juste dessous, dans la même fenêtre (puce décochée). */
  function splitFoldLine(ed, line, at) {
    const tail = document.createRange(); tail.setStart(at.startContainer, at.startOffset); tail.setEnd(line, line.childNodes.length);
    const rest = tail.extractContents(), next = line.cloneNode(false);
    next.appendChild(rest);
    if (line.hasAttribute('data-ck')) next.setAttribute('data-ck', '0');
    [line, next].forEach(l => { if (!l.textContent && !l.querySelector('[data-voc], [data-dt], [data-ls], img')) { l.textContent = ''; l.appendChild(document.createElement('br')); } });
    line.after(next);
    const r = document.createRange(); r.setStart(next, 0); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    fire(ed);
  }
  document.addEventListener('beforeinput', e => {
    if (e.inputType !== 'insertParagraph') return;
    const el = caretEl(), ed = el && el.closest('#app .rte'); if (!ed) return;
    const ck = el.closest('[data-ck]');
    if (ck && ed.contains(ck) && !ck.textContent.trim() && !ck.querySelector('[data-voc]')) { e.preventDefault(); stripPuce(ck); setCaret(ed, ck); fire(ed); return; }
    // une ligne (puce ou texte) d'une fenêtre déroulante : on coupe la ligne nous-mêmes, la nouvelle reste dans la même fenêtre
    // (le moteur d'iPhone coupait la fenêtre en deux : la nouvelle ligne se retrouvait dans une seconde fenêtre)
    const s = getSelection(), line = el.closest('div');
    if (s.rangeCount && s.isCollapsed && line && line.parentElement && line.parentElement.matches('[data-fold]') && ed.contains(line) && !el.closest('li, ul, ol')) {
      e.preventDefault(); splitFoldLine(ed, line, s.getRangeAt(0)); return;
    }
    if (ck && ed.contains(ck)) return;
    const f = el.closest('[data-fold]');
    if (f && ed.contains(f) && el === f) {   // texte directement dans la fenêtre : on en fait des lignes, sinon « Entrée » couperait la fenêtre en deux
      const lines = linesOf({ ed, range: getSelection().getRangeAt(0).cloneRange() });
      setCaret(ed, lines[0]);
    }
  }, true);
  /* Puces sur deux ou trois colonnes : dans une puce VIDE qui commence une rangée, le navigateur envoie la frappe à la fin de la puce précédente (le curseur y est,
   * mais l'insertion se fait ailleurs) : la première lettre, on l'écrit nous-mêmes dans la puce ; la suite est un texte ordinaire. */
  document.addEventListener('beforeinput', e => {
    if (e.inputType !== 'insertText' || !e.data) return;
    const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return;
    const el = caretEl(), line = el && el.closest('#app .rte [data-ck][data-cols]'); if (!line || line.textContent || line.querySelector('[data-voc], [data-dt], [data-ls]')) return;
    const ed = line.closest('.rte'); if (!ed || !line.isContentEditable) return;
    e.preventDefault();
    line.textContent = e.data;
    const r = document.createRange(); r.setStart(line.firstChild, line.firstChild.length); r.collapse(true); s.removeAllRanges(); s.addRange(r);
    ed.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: e.data }));
  }, true);
  document.addEventListener('input', e => {
    if (e.inputType !== 'insertParagraph') return;
    const el = caretEl(), ck = el && el.closest('#app .rte [data-ck]'); if (!ck) return;
    const prev = ck.previousElementSibling; if (!prev || !prev.hasAttribute('data-ck')) return;
    (prev.textContent.trim() ? ck : prev).setAttribute('data-ck', '0');
  }, true);

  /* ---------- Les six boutons ---------- */
  function addCheck(ctx) {
    const lines = linesOf(ctx), plain = lines.filter(l => l.tagName === 'DIV' && !l.hasAttribute('data-fold'));
    if (!plain.length) { const d = emptyLine(); d.setAttribute('data-ck', '0'); lines.pop().after(d); joinList(d); setCaret(ctx.ed, d); return fire(ctx.ed); }
    const off = plain.every(l => l.hasAttribute('data-ck'));
    plain.forEach(l => { if (off) stripPuce(l); else if (!l.hasAttribute('data-ck')) { l.setAttribute('data-ck', '0'); joinList(l); } });
    setCaret(ctx.ed, plain[plain.length - 1]); fire(ctx.ed);
  }
  /** Fenêtre « Listing ». `chip` : le bouton « ＋ listing » du texte qui l'ouvre (inutile alors d'en proposer un autre ; les éléments vont sous sa ligne). */
  function listingSheet(ctx, chip) {
    openSheet(`<h3>Ajouter un ou plusieurs éléments</h3><p class="meta">Une ligne de texte = un élément de la liste.</p>
      <textarea id="aj-list" rows="10"></textarea>${chip ? '' : '<button type="button" class="aj-wide" data-btn>＋ Créer un bouton « + listing »</button>'}<div class="row" style="margin-top:12px"><button class="grow" data-no>Annuler</button><button class="grow btn-gold" data-ok>Ajouter</button></div>`, c => {
      setTimeout(() => $('#aj-list', c).focus(), 60);
      $('[data-no]', c).onclick = closeSheet;
      const mk = $('[data-btn]', c);
      if (mk) mk.onclick = () => {   // un bouton qui reste dans le texte, pour ajouter des éléments à cet endroit quand on veut
        closeSheet(); if (!ctx.ed.isConnected) return;
        const btn = document.createElement('span'); btn.setAttribute('data-ls', '1'); btn.textContent = '＋ listing';
        putInline(ctx, btn); fire(ctx.ed);
        toast('Touche « + listing » pour ajouter des éléments sous cette ligne.');
      };
      $('[data-ok]', c).onclick = () => {
        const rows = $('#aj-list', c).value.split('\n').map(l => l.replace(/^\s*(?:[-*•☐☑]|\[[ xX]?\])\s*/, '').trim()).filter(Boolean);
        closeSheet(); if (!rows.length || !ctx.ed.isConnected) return;
        if (chip) { if (!chip.isConnected) return toast('Le bouton « + listing » a été supprimé.'); const r = document.createRange(); r.setStartAfter(chip); r.collapse(true); ctx = { ed: ctx.ed, range: r }; }
        const added = rows.map(t => { const d = document.createElement('div'); d.setAttribute('data-ck', '0'); d.textContent = t; return d; });
        putBlocks(ctx, added); added.forEach(joinList);
        fire(ctx.ed); toast(`${rows.length} élément${rows.length > 1 ? 's' : ''} ajouté${rows.length > 1 ? 's' : ''}.`);
      };
    });
  }

  /* ----- Bibliothèque : là où l'on enregistre un lien ou un vocal, et d'où on les recharge ----- */
  const holders = type => activeNotes().filter(n => n.type === type && !n.lock);
  const stored = type => holders(type).flatMap(n => n.data.items.map(it => ({ it, from: noteTitle(n) })));
  const targetSelect = type => { const l = type === 'voice' ? [] : holders(type); return l.length > 1 ? `<label class="aj-where" hidden>Ranger dans<select name="where">${l.map(n => `<option value="${n.id}">${esc(noteTitle(n))}</option>`).join('')}</select></label>` : ''; };
  function store(type, where, it) {
    if (type === 'voice') { const v = newNote('voice', it.titre || 'vocal'); v.data.items.push(it); touch(v); save(); return v; }   // un vocal = un document
    const n = (where && noteById(where)) || holders(type)[0] || newNote(type, TYPE_META[type].def);
    n.data.items.push(it); touch(n); save();
    return n;
  }
  const libCheck = (type, text) => `<label class="row aj-lib" style="gap:8px"><input type="checkbox" name="lib" style="width:auto"><span>${text}</span></label>${targetSelect(type)}`;
  const bindLibCheck = c => { const cb = $('[name=lib]', c), w = $('.aj-where', c); if (cb && w) cb.onchange = () => { w.hidden = !cb.checked; }; };
  /** Bouton « Charger… » : déplie la liste des éléments existants, avec filtre. */
  function bindLoader(c, list, label, onPick) {
    const btn = $('[data-load]', c), zone = $('.aj-load', c);
    btn.onclick = () => {
      zone.hidden = !zone.hidden; if (zone.hidden) return;
      if (!list.length) { zone.innerHTML = '<p class="empty small">Rien d’enregistré pour l’instant.</p>'; return; }
      zone.innerHTML = '<input type="search" placeholder="Filtrer…" aria-label="Filtrer"><div class="pick-list"></div>';
      const draw = q => {
        const f = norm(q);
        $('.pick-list', zone).innerHTML = list.map((x, i) => ({ x, i, l: label(x) })).filter(o => !f || norm(o.l.join(' ')).includes(f))
          .map(o => `<button type="button" class="pick aj-pick" data-i="${o.i}"><span class="grow"><strong>${esc(o.l[0])}</strong><br><span class="meta">${esc(o.l[1])}</span></span></button>`).join('') || '<p class="empty small">Aucun résultat.</p>';
        $$('[data-i]', zone).forEach(b => (b.onclick = () => { zone.hidden = true; onPick(list[+b.dataset.i]); }));
      };
      $('input', zone).oninput = e => draw(e.target.value);
      draw('');
    };
  }

  /* ----- Lien web ----- */
  function linkSheet({ title = '', url = '' }, onOk) {
    openSheet(`<h3>🔗 Lien web</h3><form class="form" novalidate>
      <label>Titre<input name="t" value="${esc(title)}" autocomplete="off" placeholder="Texte affiché"></label>
      <label>Lien<input name="u" value="${esc(url)}" inputmode="url" autocomplete="off" autocapitalize="off" placeholder="https://…"></label>
      <button type="button" class="aj-wide" data-load>📂 Charger un lien déjà existant</button><div class="aj-load" hidden></div>
      ${libCheck('links', 'Enregistrer le lien dans la bibliothèque (Adresses web)')}
      <div class="row" style="margin-top:8px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Valider</button></div></form>`, c => {
      const f = $('form', c);
      bindLibCheck(c);
      setTimeout(() => (title ? f.elements.u : f.elements.t).focus(), 60);
      bindLoader(c, stored('links').filter(x => x.it.url), x => [x.it.titre || hostOf(x.it.url), `${x.it.url} · ${x.from}`], x => { f.elements.u.value = x.it.url; if (!title) f.elements.t.value = x.it.titre || ''; });
      $('[data-no]', c).onclick = closeSheet;
      f.onsubmit = e => {
        e.preventDefault();
        const u = Core.safeUrl(f.elements.u.value), t = f.elements.t.value.trim() || (u && hostOf(u));
        if (!u) return toast('Adresse web invalide (http ou https).');
        const keep = f.elements.lib.checked, where = f.elements.where ? f.elements.where.value : '';
        closeSheet();
        if (keep) { if (stored('links').some(x => x.it.url === u)) toast('Ce lien est déjà dans la bibliothèque.'); else { store('links', where, { id: uid(), titre: t, url: u, cat: '', note: '' }); toast('Lien enregistré dans la bibliothèque ✓'); } }
        onOk(t, u);
      };
    });
  }
  function addLink(ctx) {
    const el = ctx.range.startContainer.nodeType === 1 ? ctx.range.startContainer : ctx.range.startContainer.parentElement, a = !ctx.none && el.closest('a');
    if (a && ctx.ed.contains(a)) return editLink(ctx.ed, a);
    const text = ctx.none ? '' : ctx.range.toString().trim();
    if (!ctx.range.collapsed && (ctx.range.cloneContents().querySelector('div, p, li, br') || /\n/.test(text))) return toast('Sélectionne du texte sur une seule ligne.');
    linkSheet({ title: text }, (t, u) => {
      if (!ctx.ed.isConnected) return;
      const link = document.createElement('a'); link.href = u; link.textContent = t;
      putInline(ctx, link); fire(ctx.ed);
    });
  }
  function editLink(ed, a) {
    linkSheet({ title: a.textContent, url: a.getAttribute('href') }, (t, u) => { if (!a.isConnected) return; a.setAttribute('href', u); a.textContent = t; fire(ed); });
  }
  function linkPop(ed, a) {
    const url = a.getAttribute('href') || '';
    popCard(`<h3>${esc(a.textContent)}</h3><p class="meta aj-url">${esc(url)}</p><div class="btn-list">
      <a class="btn btn-open" href="${esc(url)}" target="_blank" rel="noopener noreferrer">↗ Ouvrir le lien</a><button data-e>✎ Modifier</button><button data-r>Retirer le lien (garder le texte)</button></div>`, c => {
      $('.btn-open', c).onclick = () => setTimeout(closePop, 50);
      $('[data-e]', c).onclick = () => { closePop(); editLink(ed, a); };
      $('[data-r]', c).onclick = () => { closePop(); a.replaceWith(...a.childNodes); fire(ed); };
    });
  }

  /* ----- Vocal ----- */
  /** Micro → { stop() : Promise<{ blob, dur }>, cancel() } ; null si refusé ou indisponible. */
  async function record() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { toast('Enregistrement audio non disponible sur cet appareil.'); return null; }
    let stream, mr;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { toast('Micro refusé : autorise-le dans les réglages du navigateur.'); return null; }
    const release = () => stream.getTracks().forEach(t => t.stop()), mime = pickMime(), chunks = [], t0 = Date.now();
    try { mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); }
    catch (e) { release(); toast('Enregistrement audio non disponible sur cet appareil.'); return null; }
    mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const done = new Promise(res => { mr.onstop = () => { release(); res({ blob: new Blob(chunks, { type: mr.mimeType || mime || 'audio/webm' }), dur: Math.round((Date.now() - t0) / 1000) }); }; });
    mr.start(1000);
    const stop = () => { if (mr.state !== 'inactive') mr.stop(); return done; };
    return { t0, stop, cancel: () => { stop(); } };
  }
  function addVoice(ctx) {
    openSheet(`<h3>🎙️ Vocal</h3><form class="form">
      <div class="vrec aj-rec"><button type="button" data-rec class="aj-recbtn">🎙️ Enregistrer</button><span class="vtimer"></span></div>
      <audio controls hidden></audio>
      <label>Nom<input name="t" autocomplete="off" maxlength="120" placeholder="vocal"></label>
      <button type="button" class="aj-wide" data-load>📂 Charger un vocal déjà existant</button><div class="aj-load" hidden></div>
      ${libCheck('voice', 'Enregistrer dans la bibliothèque (Mémos vocaux)')}
      <div class="row" style="margin-top:8px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Insérer</button></div></form>`, c => {
      const f = $('form', c), btn = $('[data-rec]', c), timer = $('.vtimer', c), audio = $('audio', c);
      let rc = null, starting = false, made = null, chosen = null, url = '';
      const preview = blob => { if (url) URL.revokeObjectURL(url); url = blob ? URL.createObjectURL(blob) : ''; audio.hidden = !blob; if (blob) audio.src = url; };
      const hideLib = off => { $('.aj-lib', c).hidden = off; if (off) { f.elements.lib.checked = false; const w = $('.aj-where', c); if (w) w.hidden = true; } };
      const finish = async () => {
        const r = rc; rc = null; if (!r) return;
        const x = await r.stop();
        btn.textContent = '🎙️ Recommencer'; btn.classList.remove('recording');
        if (!x.blob.size || x.dur < 1) return toast('Enregistrement trop court : ignoré.');
        made = x; chosen = null; timer.textContent = fmtDur(x.dur); preview(x.blob); hideLib(false);
      };
      const watch = setInterval(() => {
        if (!c.isConnected) { clearInterval(watch); if (rc) rc.cancel(); if (url) URL.revokeObjectURL(url); return; }   // fenêtre fermée : le micro est coupé
        if (rc) timer.textContent = fmtDur(Math.round((Date.now() - rc.t0) / 1000));
      }, 300);
      btn.onclick = async () => {
        if (rc) return finish();
        if (starting) return;
        starting = true; const r = await record(); starting = false;
        if (!r) return;
        if (!c.isConnected) return r.cancel();
        rc = r; preview(null); btn.textContent = '⏹ Arrêter'; btn.classList.add('recording'); timer.textContent = fmtDur(0);
      };
      bindLibCheck(c);
      bindLoader(c, stored('voice'), x => [x.it.titre || 'vocal', `${dateFR(x.it.at || 0)} · ${fmtDur(x.it.dur || 0)} · ${x.from}`], x => {
        chosen = x.it; made = null; f.elements.t.value = x.it.titre || ''; timer.textContent = fmtDur(x.it.dur || 0); hideLib(true);
        AudioStore.get(x.it.id).then(b => { if (!c.isConnected) return; if (b) preview(b); else { preview(null); toast('Son absent de cet appareil.'); } }).catch(() => {});
      });
      $('[data-no]', c).onclick = closeSheet;
      f.onsubmit = async e => {
        e.preventDefault();
        if (rc) await finish();
        if (!made && !chosen) return toast('Enregistre un vocal, ou charges-en un.');
        const name = f.elements.t.value.trim(), keep = !!made && f.elements.lib.checked, where = f.elements.where ? f.elements.where.value : '';
        let id = chosen && chosen.id, dur = chosen ? chosen.dur || 0 : made.dur;
        if (made) {
          id = uid();
          try { await AudioStore.put(id, made.blob); } catch (x) { return toast('Stockage audio impossible (espace insuffisant ?).'); }
        }
        if (!c.isConnected) return;
        closeSheet(); if (!ctx.ed.isConnected) return;
        const chip = document.createElement('span');
        chip.setAttribute('data-voc', id); chip.setAttribute('data-dur', String(Math.min(99999, dur))); chip.textContent = name || 'vocal';
        putInline(ctx, chip); fire(ctx.ed);
        if (keep) { store('voice', where, { id, titre: name || 'vocal', dur: made.dur, at: Date.now(), mime: made.blob.type, note: '' }); toast('Vocal enregistré dans la bibliothèque ✓'); }
      };
    });
  }
  function voicePop(ed, chip) {
    const id = chip.getAttribute('data-voc'), dur = +chip.getAttribute('data-dur') || 0, name = chip.textContent === 'vocal' ? '' : chip.textContent;
    const inLib = () => stored('voice').some(x => x.it.id === id);
    popCard(`<h3>🎙️ ${esc(chip.textContent)}</h3><audio controls class="aj-audio"></audio><div class="form"><label>Nom<input name="t" value="${esc(name)}" maxlength="120" placeholder="vocal" autocomplete="off"></label></div>
      <div class="btn-list">${inLib() ? '<p class="meta">Déjà dans la bibliothèque (Mémos vocaux).</p>' : '<button data-lib>💾 Enregistrer dans la bibliothèque</button>'}
      <button data-r>🗑 Retirer du texte</button><button class="btn-gold" data-ok>OK</button></div>`, c => {
      const audio = $('audio', c), input = $('[name=t]', c);
      let url = '';
      AudioStore.get(id).then(b => { if (!c.isConnected) return; if (!b) { audio.outerHTML = '<p class="meta">Son absent de cet appareil (enregistré ailleurs ou effacé).</p>'; return; } url = URL.createObjectURL(b); audio.src = url; audio.play().catch(() => {}); }).catch(() => {});
      const watch = setInterval(() => { if (!c.isConnected) { clearInterval(watch); if (url) URL.revokeObjectURL(url); } }, 500);
      const rename = () => { const v = input.value.trim() || 'vocal'; if (chip.isConnected && v !== chip.textContent) { chip.textContent = v; fire(ed); } };
      input.onchange = rename;
      const lib = $('[data-lib]', c);
      if (lib) lib.onclick = () => AudioStore.get(id).then(b => {
        if (!b) return toast('Son absent de cet appareil.');
        if (!inLib()) store('voice', '', { id, titre: input.value.trim() || 'vocal', dur, at: Date.now(), mime: b.type, note: '' });
        lib.outerHTML = '<p class="meta">Enregistré dans la bibliothèque ✓</p>';
      });
      $('[data-r]', c).onclick = () => { closePop(); chip.remove(); fire(ed); toast('Vocal retiré (↶ pour le rétablir).'); };
      $('[data-ok]', c).onclick = () => { rename(); closePop(); };
    });
  }

  /* ----- Fenêtre déroulante ----- */
  /** Ramène une sélection à son texte réellement choisi (sans blancs ni début de ligne voisine en tête ou en queue : triple clic, etc.). null si rien de sélectionné. */
  function tightRange(r) {
    const root = r.commonAncestorContainer; if (root.nodeType === 3) return r.toString().trim() ? r : null;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let first = null, last = null;
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!r.intersectsNode(n)) continue;
      const from = n === r.startContainer ? r.startOffset : 0, to = n === r.endContainer ? r.endOffset : n.length;
      if (!n.data.slice(from, to).trim()) continue;
      if (!first) first = { n, at: from };
      last = { n, at: to };
    }
    if (!first) return null;
    const t = document.createRange(); t.setStart(first.n, first.at); t.setEnd(last.n, last.at); return t;
  }
  /** Les seuls blocs touchés par la sélection, au niveau du texte : une liste à puces/numéros ou une ligne à retours (<br>) est coupée pour ne garder que les éléments / lignes choisis. */
  function selectedBlocks(ed, range) {
    const mark = at => { const m = document.createElement('i'), r = range.cloneRange(); r.collapse(at); r.insertNode(m); return m; };
    const end = mark(false), start = mark(true);
    toLines(ed);
    const has = (el, m) => el === m || el.contains(m);
    const kids = [...ed.children], ia = kids.findIndex(c => has(c, start)), ib = Math.max(ia, kids.findIndex(c => has(c, end)));
    const out = [];
    kids.slice(ia, ib + 1).forEach((c, k) => {
      const first = k === 0, last = c === kids[ib];
      if (/^(UL|OL)$/.test(c.tagName)) {
        const li = [...c.children], si = first ? Math.max(0, li.findIndex(x => has(x, start))) : 0, ei = last ? Math.max(si, li.findIndex(x => has(x, end))) : li.length - 1;
        if (si === 0 && ei === li.length - 1) return out.push(c);
        const base = c.tagName === 'OL' ? (parseInt(c.getAttribute('start'), 10) || 1) : 0;
        const piece = (from, to) => { const l = c.cloneNode(false); if (base && base + from !== 1) l.setAttribute('start', base + from); l.append(...li.slice(from, to)); return l; };
        const before = si ? piece(0, si) : null, mid = piece(si, ei + 1), after = ei < li.length - 1 ? piece(ei + 1, li.length) : null;
        c.replaceWith(...[before, mid, after].filter(Boolean));
        return out.push(mid);
      }
      if (c.tagName === 'DIV' && !c.hasAttribute('data-fold') && !c.querySelector('[data-fold]') && [...c.children].some(x => x.nodeName === 'BR') && [...c.childNodes].some((x, i, all) => x.nodeName === 'BR' && i < all.length - 1)) {
        const rows = []; let row = c.cloneNode(false);
        [...c.childNodes].forEach(x => { if (x.nodeName === 'BR') { if (!row.childNodes.length) row.appendChild(x); rows.push(row); row = c.cloneNode(false); } else row.appendChild(x); });
        if (row.childNodes.length) rows.push(row);
        c.replaceWith(...rows);
        const si = first ? Math.max(0, rows.findIndex(x => has(x, start))) : 0, ei = last ? Math.max(si, rows.findIndex(x => has(x, end))) : rows.length - 1;
        return out.push(...rows.slice(si, ei + 1));
      }
      out.push(c);
    });
    start.remove(); end.remove();
    out.forEach(l => { l.normalize(); if (!l.firstChild) l.appendChild(document.createElement('br')); });
    return out;
  }
  function addFold(ctx) {
    if (ctx.multi) { const r = ctx.multi.cloneRange(); r.collapse(false); ctx = { ed: ctx.ed, range: r }; }   // morceaux séparés : on n'enferme rien, la fenêtre vide vient après le dernier
    if (boxOf(ctx.range.startContainer, ctx.ed) !== ctx.ed) return toast('On ne peut pas mettre une fenêtre déroulante dans une autre.');
    const f = document.createElement('div'); f.setAttribute('data-fold', '1');
    const tight = !ctx.none && !ctx.range.collapsed && tightRange(ctx.range);
    if (tight) {   // du texte est sélectionné : les lignes touchées (successives) passent dans la fenêtre, la première en est le titre
      if (boxOf(tight.endContainer, ctx.ed) !== ctx.ed) return toast('La sélection touche déjà une fenêtre déroulante.');
      const lines = selectedBlocks(ctx.ed, tight);
      if (lines.some(l => l.hasAttribute('data-fold') || l.querySelector('[data-fold]'))) return toast('La sélection contient déjà une fenêtre déroulante.');
      lines[0].before(f); f.append(...lines);
      if (!f.nextElementSibling) f.after(emptyLine());
      fire(ctx.ed); setCaret(ctx.ed, lines[lines.length - 1]);
      return;
    }
    const line = emptyLine(); f.appendChild(line);
    putBlocks(ctx, [f]);
    if (!f.nextElementSibling) f.after(emptyLine());
    fire(ctx.ed); setCaret(ctx.ed, line);
  }
  function toggleFold(f) {
    f.classList.toggle('shut');
    const ed = f.closest('.rte');
    if (f.classList.contains('shut') && f.contains(getSelection().anchorNode)) { getSelection().removeAllRanges(); if (ed.contains(document.activeElement)) document.activeElement.blur(); }
    decorate(ed);
  }
  /** Met du texte mis en forme dans le presse-papiers (html + texte brut). */
  async function writeClip(html, text) {
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
        return true;
      }
    } catch (x) { /* repli ci-dessous */ }
    let ok = false;
    const h = e => { e.stopImmediatePropagation(); e.clipboardData.setData('text/html', html); e.clipboardData.setData('text/plain', text); e.preventDefault(); ok = true; };
    document.addEventListener('copy', h, true);
    try { document.execCommand('copy'); } catch (x) { /* ignoré */ }
    document.removeEventListener('copy', h, true);
    return ok;
  }
  /* Copier / couper un passage qui contient une fenêtre rétractée : elle est insélectionnable (user-select: none), donc le navigateur l'oublierait ;
   * on fournit nous-mêmes le contenu complet du passage (fenêtres comprises). Les autres sélections suivent le chemin habituel. */
  function foldSelection() {
    const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return null;
    const r = s.getRangeAt(0), at = r.commonAncestorContainer, ed = (at.nodeType === 1 ? at : at.parentElement).closest('#app .rte'); if (!ed) return null;
    if (![...ed.querySelectorAll('[data-fold].shut')].some(f => r.intersectsNode(f))) return null;
    const d = document.createElement('div'); d.appendChild(r.cloneContents());
    const html = Core.cleanHtml(d.innerHTML);
    return { html, text: Core.htmlText(html) };
  }
  ['copy', 'cut'].forEach(kind => document.addEventListener(kind, e => {
    const x = foldSelection(); if (!x || !e.clipboardData) return;
    e.clipboardData.setData('text/html', x.html); e.clipboardData.setData('text/plain', x.text); e.preventDefault();
    if (kind === 'cut') document.execCommand('delete');
  }));
  const firstLine = f => { const t = Core.htmlText(Core.cleanHtml(f.innerHTML)).split('\n').map(s => s.trim()).find(Boolean); return t || ''; };
  const pageTags = () => allTags(buildIndex()).slice(0, 40);
  const cleanTag = v => { const t = v.trim().replace(/^#+/, '').replace(/\s+/g, '-'); return /^\p{L}[\p{L}\p{N}_-]{0,39}$/u.test(t) ? t : ''; };
  function foldConfig(ed, f) {
    const page = () => { const r = parseRoute(); return r.name === 'note' ? noteById(r.id) : null; };
    const locked = !!(page() && page().lock);
    const bg = +f.getAttribute('data-bg') || 0;
    popCard(`<h3>Fenêtre déroulante</h3>
      <div class="aj-lab">Couleur du fond</div><div class="swatches" data-k="bg">${FOLD_COLORS.map((col, i) => `<button type="button" class="swatch ${i === bg ? 'on' : ''}" data-v="${i}" style="background:${col}" aria-label="${i ? 'Couleur ' + i : 'Sans couleur'}">${i ? '' : '∅'}</button>`).join('')}</div>
      <div class="aj-lab">À l’ouverture de la page</div>${seg('def', [['0', 'Déroulée'], ['1', 'Rétractée']], f.hasAttribute('data-shut') ? '1' : '0')}
      <div class="aj-lab">Ajouter un raccourci (#)</div><div class="row"><span><b>#</b></span><input type="text" class="grow" data-tag placeholder="thème" autocomplete="off" autocapitalize="off"><button type="button" data-addtag>Ajouter</button></div>
      <div class="tags aj-tags">${pageTags().slice(0, 12).map(t => `<button type="button" class="chip" data-t="${esc(t.label)}">#${esc(t.label)}</button>`).join('')}</div>
      <div class="btn-list"><button data-copy>⧉ Copier la fenêtre${locked ? ' (copie non protégée)' : ''}</button><div class="row aj-dup"><button type="button" class="grow" data-dup>⧉ Copier / coller</button><button type="button" class="mini" data-dm aria-label="Une copie de moins">−</button><b data-dn class="aj-dn">1</b><button type="button" class="mini" data-dp aria-label="Une copie de plus">+</button></div><button data-note>📝 Enregistrer sous forme de note${locked ? ' (copie non protégée)' : ''}</button><button data-r>🗑 Supprimer la fenêtre</button><button class="btn-gold" data-ok>Fermer</button></div>`, c => {
      bindSeg(c, 'bg', v => { if (+v) f.setAttribute('data-bg', v); else f.removeAttribute('data-bg'); fire(ed); });
      bindSeg(c, 'def', v => { if (v === '1') f.setAttribute('data-shut', '1'); else f.removeAttribute('data-shut'); f.classList.toggle('shut', v === '1'); fire(ed); });
      const addTag = v => {
        const t = cleanTag(v); if (!t) return toast('Un raccourci commence par une lettre (lettres, chiffres, - ou _).');
        if (Core.extractTags(Core.htmlText(Core.cleanHtml(f.innerHTML))).some(x => x.key === Core.tagKey(t))) return toast('Ce raccourci y est déjà.');
        toLines(f);
        let line = f.lastElementChild;
        if (line.tagName !== 'DIV') { line = document.createElement('div'); f.appendChild(line); }
        if (isEmptyLine(line)) line.textContent = ''; else line.appendChild(document.createTextNode(' '));
        line.appendChild(document.createTextNode('#' + t));
        fire(ed); $('[data-tag]', c).value = ''; toast(`Raccourci #${t} ajouté ✓`);
      };
      $('[data-addtag]', c).onclick = () => addTag($('[data-tag]', c).value);
      $('[data-tag]', c).onkeydown = e => { if (e.key === 'Enter') addTag(e.target.value); };
      $$('[data-t]', c).forEach(b => (b.onclick = () => addTag(b.dataset.t)));
      $('[data-copy]', c).onclick = async () => {
        const html = Core.cleanHtml(f.outerHTML), text = Core.htmlText(html);
        if (!text && !Core.hasWidget(html)) return toast('La fenêtre est vide.');
        toast(await writeClip(html, text) ? 'Fenêtre copiée ✓ (à coller dans une note)' : 'Copie impossible ici.');
      };
      let copies = 1;   // « Copier / coller dessous » : nombre de copies collées juste sous la fenêtre
      const setCopies = v => { copies = Math.max(1, Math.min(20, v)); $('[data-dn]', c).textContent = copies; };
      $('[data-dm]', c).onclick = () => setCopies(copies - 1);
      $('[data-dp]', c).onclick = () => setCopies(copies + 1);
      $('[data-dup]', c).onclick = () => {
        const html = Core.cleanHtml(f.outerHTML), t = document.createElement('template'); t.innerHTML = html;
        const model = t.content.firstElementChild;
        if (!model || !model.hasAttribute('data-fold')) return toast('Copie impossible.');
        for (let i = 0; i < copies; i++) f.after(model.cloneNode(true));
        fire(ed); closePop(); toast(copies > 1 ? `${copies} copies collées sous la fenêtre ✓ (↶ pour annuler)` : 'Copie collée sous la fenêtre ✓ (↶ pour annuler)');
      };
      $('[data-note]', c).onclick = () => {
        const html = Core.cleanHtml(f.innerHTML), text = Core.htmlText(html);
        if (!text && !Core.hasWidget(html)) return toast('La fenêtre est vide.');
        const src = page(), name = firstLine(f).slice(0, 40);
        const n = newNote('divers', 'Note' + (name ? ' ' + name : ''), src && src.binders ? [...src.binders] : []);
        n.data = { text, html }; touch(n); save(); closePop();
        toast('Enregistrée comme note ✓', 'Ouvrir', () => nav('#/note/' + n.id));
      };
      $('[data-r]', c).onclick = () => { closePop(); f.remove(); if (!ed.firstChild) ed.appendChild(emptyLine()); fire(ed); toast('Fenêtre supprimée (↶ pour la rétablir).'); };
      $('[data-ok]', c).onclick = closePop;
    });
  }

  /* ----- Date : bouton provisoire → date du jour (toucher) ou date choisie dans un calendrier (appui long) ----- */
  function addDate(ctx) {
    const chip = document.createElement('span'); chip.setAttribute('data-dt', '1'); chip.textContent = '📅';
    putInline(ctx, chip); fire(ctx.ed);
    toast('Touche le bouton : date du jour. Maintiens : choisir une date.');
  }
  /** Le bouton devient du texte : la date (définitive). */
  function setDate(ed, el, ms) {
    el.replaceWith(document.createTextNode(dateFR(ms)));
    fire(ed);
  }
  function datePick(ed, el) {
    let y = new Date().getFullYear(), m = new Date().getMonth();
    popCard('<div class="aj-cal"></div>', c => {
      const box = $('.aj-cal', c), now = new Date();
      const draw = () => {
        const lead = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
        let cells = '<span></span>'.repeat(lead);
        for (let d = 1; d <= days; d++) cells += `<button type="button" data-d="${d}"${y === now.getFullYear() && m === now.getMonth() && d === now.getDate() ? ' class="today"' : ''}>${d}</button>`;
        box.innerHTML = `<div class="aj-cal-head"><button type="button" data-mv="-1" aria-label="Mois précédent">‹</button><b>${MOIS[m]} ${y}</b><button type="button" data-mv="1" aria-label="Mois suivant">›</button></div>
          <div class="aj-cal-grid">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(d => `<i>${d}</i>`).join('')}${cells}</div><div class="btn-list"><button type="button" data-no>Annuler</button></div>`;
      };
      box.onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.mv) { m += +b.dataset.mv; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } draw(); }
        else if (b.dataset.d) { closePop(); if (el.isConnected) setDate(ed, el, new Date(y, m, +b.dataset.d, 12).getTime()); }
        else closePop();
      };
      draw();
    });
  }

  /* ----- Raccourcis (#) ----- */
  function tagSheet(ctx) {
    const tags = pageTags();
    openSheet(`<h3># Raccourcis</h3>${tags.length ? `<div class="tags aj-tags">${tags.map(t => `<button type="button" class="chip" data-t="${esc(t.label)}">#${esc(t.label)} <span class="meta">${t.count}</span></button>`).join('')}</div>` : '<p class="empty small">Aucun raccourci pour l’instant : crées-en un ci-dessous.</p>'}
      <form class="row"><span><b>#</b></span><input type="text" class="grow" name="t" placeholder="nouveau raccourci" autocomplete="off" autocapitalize="off"><button class="btn-gold" type="submit">Insérer</button></form>`, c => {
      const insert = v => {
        const t = cleanTag(v); if (!t) return toast('Un raccourci commence par une lettre (lettres, chiffres, - ou _).');
        closeSheet(); if (!ctx.ed.isConnected) return;
        const r = ctx.range.cloneRange(); r.collapse(false);
        const before = document.createRange(); before.selectNodeContents(boxOf(r.startContainer, ctx.ed)); before.setEnd(r.startContainer, r.startOffset);
        const glue = !ctx.none && /\S$/.test(before.toString()) ? ' ' : '';
        putInline({ ...ctx, range: r }, document.createTextNode(glue + '#' + t)); fire(ctx.ed);
      };
      $$('[data-t]', c).forEach(b => (b.onclick = () => insert(b.dataset.t)));
      $('form', c).onsubmit = e => { e.preventDefault(); insert(e.target.elements.t.value); };
    });
  }

  /* ---------- Fenêtre centrale sur fond flou (configuration) ---------- */
  function popCard(html, bind) {
    const p = $('#pop');
    p.innerHTML = `<div class="pop-card aj-cfg" role="dialog">${html}</div>`;
    p.hidden = false;
    const c = $('.pop-card', p);
    c.addEventListener('click', e => e.stopPropagation());   // seul un toucher en dehors ferme
    bind(c);
  }
  window.addEventListener('hashchange', closePop);
  const seg = (k, opts, val) => `<div class="aj-seg" data-k="${k}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${v === val ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const bindSeg = (c, k, fn) => $$(`[data-k="${k}"] [data-v]`, c).forEach(b => (b.onclick = () => { $$(`[data-k="${k}"] [data-v]`, c).forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset.v); }));

  /* ---------- Puces ---------- */
  function toggleCheck(ed, ck) {
    Hist.commit();
    const on = ck.getAttribute('data-ck') !== '1';
    if (on && ck.hasAttribute('data-del')) {
      const box = ck.parentElement; ck.remove(); if (!box.firstChild) box.appendChild(emptyLine());
      fire(ed); return toast('Ligne supprimée.', 'Rétablir', Hist.undo);
    }
    ck.setAttribute('data-ck', on ? '1' : '0'); fire(ed);
  }
  /** La liste (puces qui se suivent) dont fait partie cette puce. */
  function listOf(ck) {
    const out = [ck];
    for (let p = ck.previousElementSibling; p && p.hasAttribute('data-ck'); p = p.previousElementSibling) out.unshift(p);
    for (let p = ck.nextElementSibling; p && p.hasAttribute('data-ck'); p = p.nextElementSibling) out.push(p);
    return out;
  }
  const CUT_HELP = { wrap: 'Le texte se répartit sur plusieurs lignes.', roll: 'Le texte est coupé ; ▾ le déroule en entier.', hover: 'Le texte est coupé ; il s’affiche en entier au survol (écran tactile : un appui ouvre une fenêtre, un autre la referme).' };
  function checkConfig(ed, ck) {
    const get = () => ({ strike: ck.getAttribute('data-strike') === '0' ? '0' : '1', del: ck.hasAttribute('data-del') ? '1' : '0', box: ck.getAttribute('data-box') || '2', col: ck.getAttribute('data-col') || '0',
      cols: ck.getAttribute('data-cols') || '1', cut: ck.getAttribute('data-cut') || 'wrap' });
    const now_ = get();
    const set = (el, k, v) => {
      if (k === 'col') return Rich.paintLine(el, +v);   // la puce et son texte
      const attr = 'data-' + k, def = { strike: '1', del: '0', box: '2', col: '0', cols: '1', cut: 'wrap' }[k];
      if (v === def) el.removeAttribute(attr); else el.setAttribute(attr, v);
      if (k === 'cut') el.classList.remove('open', 'cut', 'editing');
    };
    popCard(`<h3>Puce à cocher</h3>
      <div class="aj-lab">Cochée = texte barré</div>${seg('strike', [['1', 'Oui'], ['0', 'Non']], now_.strike)}
      <div class="aj-lab">Cochée = ligne supprimée <span class="meta">(↶ la rétablit)</span></div>${seg('del', [['1', 'Oui'], ['0', 'Non']], now_.del)}
      <div class="aj-lab">Taille de la puce</div>${seg('box', [['1', 'Petite'], ['2', 'Normale'], ['3', 'Grande'], ['4', 'Très grande']], now_.box)}
      <div class="aj-lab">Couleur <span class="meta">(la puce et son texte)</span></div><div class="swatches" data-k="col">${PUCE_COLORS.map((col, i) => `<button type="button" class="swatch ${String(i) === now_.col ? 'on' : ''}" data-v="${i}" style="background:${col}" aria-label="${i ? 'Couleur ' + i : 'Couleur par défaut'}"></button>`).join('')}</div>
      <div class="aj-lab">Colonnes <span class="meta">(toute la liste)</span></div>${seg('cols', [['1', '1'], ['2', '2'], ['3', '3']], now_.cols)}
      <div class="aj-lab">Ligne trop longue <span class="meta">(toute la liste)</span></div>${seg('cut', [['wrap', 'Passer à la ligne'], ['roll', 'Dérouler'], ['hover', 'Survol']], now_.cut)}
      <p class="meta aj-help">${CUT_HELP[now_.cut]}</p>
      <label class="row aj-all"><input type="checkbox" data-all style="width:auto"><span>Appliquer à toutes les puces de ce texte</span></label>
      <div class="btn-list"><button class="btn-gold" data-ok>OK</button></div>`, c => {
      const all = $('[data-all]', c), every = () => $$('[data-ck]', ed);
      const targets = k => (all.checked ? every() : k === 'cols' || k === 'cut' ? listOf(ck) : [ck]);
      ['strike', 'del', 'box', 'col', 'cols', 'cut'].forEach(k => bindSeg(c, k, v => {
        if (k === 'cols') toLines(ck.parentElement);   // un texte resté hors ligne se mettrait à côté des colonnes
        targets(k).forEach(el => set(el, k, v));
        if (k === 'cut') $('.aj-help', c).textContent = CUT_HELP[v];
        fire(ed);
      }));
      all.onchange = () => { if (!all.checked) return; const v = get(); toLines(ck.parentElement); every().forEach(el => Object.entries(v).forEach(([k, x]) => { if (k !== 'col' || el !== ck) set(el, k, x); })); fire(ed); };
      $('[data-ok]', c).onclick = closePop;
    });
  }
  /* ---------- Liste numérotée : numéro de départ (appui d'1 s sur un numéro) ---------- */
  function startConfig(ed, ol) {
    const now_ = +ol.getAttribute('start') || (ol.hasAttribute('start') ? 0 : 1);
    popCard(`<h3>Liste numérotée</h3><div class="aj-lab">Numéro de départ</div>
      <div class="row aj-start"><button type="button" data-step="-1" aria-label="Moins un">−</button><input type="text" inputmode="numeric" class="grow" value="${now_}" aria-label="Numéro de départ" data-start><button type="button" data-step="1" aria-label="Plus un">＋</button></div>
      <div class="btn-list"><button class="btn-gold" data-ok>OK</button></div>`, c => {
      const input = $('[data-start]', c);
      const apply = () => {
        const v = Math.min(99999, Math.max(0, parseInt(input.value, 10)));
        if (Number.isNaN(v)) return;
        if (v === 1) ol.removeAttribute('start'); else ol.setAttribute('start', String(v));
        fire(ed);
      };
      input.oninput = apply;
      input.onkeydown = e => { if (e.key === 'Enter') closePop(); };
      selectOnTap(input);
      $$('[data-step]', c).forEach(b => (b.onclick = () => { input.value = Math.max(0, (parseInt(input.value, 10) || 0) + +b.dataset.step); apply(); }));
      $('[data-ok]', c).onclick = closePop;
    });
  }
  /** Le numéro (ou le bord gauche) d'une ligne numérotée sous ce point. */
  function numberAt(t, e) {
    const ol = t.closest('ol'); if (!ol) return null;
    const li = t.closest('li') || [...ol.children].find(x => { const r = x.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom; });
    return li && li.parentElement.tagName === 'OL' && e.clientX < li.getBoundingClientRect().left + 14 ? li : null;
  }

  /** « Survol » sur écran tactile : le texte entier dans une fenêtre, refermée par un nouvel appui. */
  function peek(ed, ck) {
    const p = $('#pop');
    p.innerHTML = '<div class="pop-card"><div class="pop-text"></div><div class="pop-tools"><button type="button" data-e>✎ Modifier</button></div></div>';
    ck.childNodes.forEach(x => $('.pop-text', p).appendChild(x.cloneNode(true)));
    p.hidden = false;
    $('[data-e]', p).onclick = e => { e.stopPropagation(); closePop(); if (ck.isConnected) { setCaret(ed, ck); syncEditing(); } };
  }

  /* ---------- Touchers et appuis longs dans un texte ---------- */
  /** Ce que désigne le point touché : puce, bandeau d'une fenêtre déroulante (ou fenêtre rétractée), vocal, lien. */
  function zoneOf(e) {
    const t = e.target, ed = t.closest && t.closest('#app .rte'); if (!ed || e.metaKey || e.ctrlKey) return null;   // ⌘ : sélection multiple (rich.js)
    const inPad = el => { const r = el.getBoundingClientRect(); return e.clientX - r.left < parseFloat(getComputedStyle(el).paddingLeft); };
    const f = t.closest('[data-fold]');
    if (f && f.classList.contains('shut')) return { kind: 'fold', el: f, ed, shut: true };
    const dt = t.closest('[data-dt]'); if (dt) return { kind: 'dt', el: dt, ed };
    const ls = t.closest('[data-ls]'); if (ls) return { kind: 'ls', el: ls, ed };
    const v = t.closest('[data-voc]'); if (v) return { kind: 'voc', el: v, ed };
    const num = numberAt(t, e); if (num) return { kind: 'num', el: num, ed };
    const ck = t.closest('[data-ck]'); if (ck && inPad(ck)) return { kind: 'ck', el: ck, ed };
    const cut = ck && ck.classList.contains('cut') && !ck.classList.contains('editing') ? ck.getAttribute('data-cut') : '';
    if (cut === 'roll' && e.clientX > ck.getBoundingClientRect().right - 32) return { kind: 'roll', el: ck, ed };   // la flèche ▾
    if (f && inPad(f)) return { kind: 'fold', el: f, ed };
    const a = t.closest('a[href]'); if (a) return { kind: 'link', el: a, ed };
    if (cut === 'hover' && (e.pointerType === 'touch' || e.pointerType === 'pen')) return { kind: 'peek', el: ck, ed };
    return null;
  }
  let press = null, swallow = false;
  const drop = () => { if (press) clearTimeout(press.timer); press = null; };
  document.addEventListener('pointerdown', e => {
    drop(); swallow = false;
    if (e.button > 0) return;
    const z = zoneOf(e); if (!z) return;
    const p = press = { ...z, x: e.clientX, y: e.clientY, long: false, timer: 0 };
    if (z.kind === 'ck' || z.kind === 'fold' || z.kind === 'num' || z.kind === 'dt') p.timer = setTimeout(() => {
      if (press !== p || !p.el.isConnected) return;
      p.long = true; swallow = true;
      if (navigator.vibrate) navigator.vibrate(15);
      if (p.kind === 'ck') checkConfig(p.ed, p.el); else if (p.kind === 'num') startConfig(p.ed, p.el.parentElement); else if (p.kind === 'dt') datePick(p.ed, p.el); else foldConfig(p.ed, p.el);
    }, LONG);
  }, true);
  document.addEventListener('pointermove', e => { if (press && !press.long && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) drop(); }, true);
  document.addEventListener('pointercancel', drop, true);
  document.addEventListener('pointerup', () => {
    const p = press; if (!p) return;
    drop(); swallow = true;
    if (p.long || !p.el.isConnected) return;
    if (p.kind === 'ck') toggleCheck(p.ed, p.el);
    else if (p.kind === 'fold') { toggleFold(p.el); measureSoon(); }
    else if (p.kind === 'num') setCaret(p.ed, p.el);
    else if (p.kind === 'roll') p.el.classList.toggle('open');
    else if (p.kind === 'peek') peek(p.ed, p.el);
    else if (p.kind === 'dt') setDate(p.ed, p.el, Date.now());
    else if (p.kind === 'ls') { Hist.commit(); listingSheet({ ed: p.ed }, p.el); }   // les éléments s'ajoutent sous la ligne du bouton
    else if (p.kind === 'voc') voicePop(p.ed, p.el);
    else linkPop(p.ed, p.el);
  }, true);
  /* Une puce vide (celle qu'Entrée vient de créer) : l'iPhone n'y place pas toujours le curseur quand on la touche, surtout dans une fenêtre déroulante ;
   * un simple toucher (hors carré à cocher) y pose donc le curseur nous-mêmes, et le vérifie un instant plus tard au cas où l'iPhone le déplacerait après coup. */
  let tap = null;
  document.addEventListener('pointerdown', e => { tap = e.isPrimary && !e.button ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null; }, true);
  document.addEventListener('pointerup', e => {
    const d = tap; tap = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || e.timeStamp - d.t > 600 || e.metaKey || e.ctrlKey) return;
    const line = e.target.closest && e.target.closest('#app .rte [data-ck]');
    if (!line || !line.isContentEditable || line.textContent.trim() || line.querySelector('[data-voc], [data-dt], [data-ls]') || zoneOf(e)) return;
    const ed = line.closest('.rte');
    const put = () => {
      if (!line.isConnected) return;
      const s = getSelection(), n = s.rangeCount && s.anchorNode, inside = n && line.contains(n.nodeType === 1 ? n : n.parentElement);
      if (!inside || document.activeElement !== ed) setCaret(ed, line);
    };
    put(); setTimeout(put, 60); setTimeout(put, 250);
  }, true);
  // sur une puce ou le bandeau d'une fenêtre : pas de sélection de texte native, qui interromprait l'appui long (iPhone)
  document.addEventListener('touchstart', e => {
    const z = e.touches.length === 1 && zoneOf({ target: e.target, clientX: e.touches[0].clientX, clientY: e.touches[0].clientY });
    if (z && (z.kind === 'ck' || z.kind === 'num' || z.kind === 'roll' || z.kind === 'dt' || z.kind === 'ls' || (z.kind === 'fold' && !z.shut)) && e.cancelable) e.preventDefault();
  }, { capture: true, passive: false });
  // le toucher d'un élément ne doit ni placer le curseur, ni ouvrir le clavier, ni suivre le lien, ni ouvrir le menu du navigateur
  document.addEventListener('mousedown', e => { if (zoneOf(e)) e.preventDefault(); }, true);
  document.addEventListener('touchend', e => { if (swallow && e.cancelable) e.preventDefault(); swallow = false; }, { capture: true, passive: false });
  document.addEventListener('contextmenu', e => { if (zoneOf(e)) e.preventDefault(); }, true);
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('.rte a[href], .rich a[href]'); if (!a) return;
    e.preventDefault();
    if (a.closest('.rich')) window.open(a.getAttribute('href'), '_blank', 'noopener');
  });

  /* ---------- La barre « Ajouts » ---------- */
  const ACT = { check: addCheck, listing: listingSheet, link: addLink, voice: addVoice, fold: addFold, tags: tagSheet, date: addDate };
  const host = $('#add-bar');
  Rich.bars.add = Rich.mountRows(host, ROWS.map(row => row.map(id => `<button type="button" data-aj="${id}"><span>${BTN[id][0]}</span>${BTN[id][1]}</button>`).join('')),
    { key: 'applimemo2.add.rows', def: '00', tab: $('#ft-add'), label: 'Ajouts' });
  host.addEventListener('click', e => {
    const b = e.target.closest('button[data-aj]'); if (!b) return;
    const ctx = context(); if (!ctx) return toast('Aucun texte sur cette page.');
    Hist.commit();
    ACT[b.dataset.aj](ctx);
  });

  return { decorate };
})();
