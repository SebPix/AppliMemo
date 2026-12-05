/* Liste : une zone de texte mis en forme qui contient des blocs déployables et des check-listes déplaçables. */
'use strict';

/* ---------- Liste : une zone de remplissage (texte mis en forme) qui contient des blocs et des check-listes ----------
 * data.parts, dans l'ordre d'affichage : { k:'text', text, html } (un morceau de texte) · { k:'blk', title, text, html } (bloc déployable) · { k:'cl', title, items, cols } (check-liste).
 * Deux blocs / check-listes peuvent se suivre sans texte entre eux (et la zone peut commencer par l'un d'eux) ; le dernier élément est toujours un texte, pour pouvoir écrire en bas.
 * La zone a toujours la taille de son contenu. Un bloc ou une check-liste se déplace d'une LIGNE de texte à la fois (↑ ↓) : le texte est coupé à cet endroit. */
const isWidget = p => p.k === 'blk' || p.k === 'cl';
/** Html d'éditeur → lignes [{ h, b }] (b : élément de bloc, affiché seul ; sinon ligne en ligne, séparée de la suivante par <br>). */
function htmlLines(html, text) {
  const box = document.createElement('div');
  box.innerHTML = Core.richOK(html, text || '') ? Core.cleanHtml(html) : esc(text || '').replace(/\n/g, '<br>');
  const lines = []; let cur = null;
  const flush = () => { if (cur !== null) { lines.push({ h: cur, b: false }); cur = null; } };
  box.childNodes.forEach(nd => {
    const tag = nd.nodeType === 1 ? nd.tagName : '';
    if (tag === 'BR') { if (cur === null) cur = ''; flush(); }
    else if (tag === 'UL' || tag === 'OL') { flush(); [...nd.children].forEach(li => lines.push({ h: `<${tag.toLowerCase()}>${li.outerHTML}</${tag.toLowerCase()}>`, b: true })); }
    else if (tag === 'DIV' || tag === 'P') { flush(); lines.push({ h: nd.outerHTML, b: true }); }
    else cur = (cur || '') + (nd.nodeType === 1 ? nd.outerHTML : esc(nd.textContent).replace(/&#39;/g, "'"));
  });
  flush();
  return lines;
}
const joinLines = lines => lines.map((l, i) => l.h + (!l.b && lines[i + 1] && !lines[i + 1].b ? '<br>' : '')).join('');
/** Remplace le contenu d'un morceau de texte (le texte brut est recalculé : html et texte restent cohérents). */
function setSeg(p, h) { h = Core.cleanHtml(h); p.text = Core.htmlText(h); if (p.text || Core.hasWidget(h)) p.html = h; else delete p.html; }
const newSeg = () => ({ id: uid(), k: 'text', text: '' });
/** Ramène les parties à la forme attendue (anciennes listes comprises) : textes voisins fusionnés, textes vides retirés (sauf le dernier), un texte en dernier. */
function normalizeParts(parts) {
  const out = [];
  parts.forEach(p => {
    const last = out[out.length - 1];
    if (!isWidget(p) && last && !isWidget(last)) setSeg(last, joinLines([...htmlLines(last.html, last.text), ...htmlLines(p.html, p.text)]));
    else out.push(p);
  });
  for (let k = out.length - 2; k >= 0; k--) if (!isWidget(out[k]) && !(out[k].text || '').trim() && !Core.hasWidget(out[k].html)) out.splice(k, 1);
  if (!out.length || isWidget(out[out.length - 1])) out.push(newSeg());
  parts.splice(0, parts.length, ...out);
}
function bodyListe(box, n, refreshTags) {
  const parts = n.data.parts, closed = new Set();   // widgets repliés (affichage uniquement) : tout est déployé par défaut
  normalizeParts(parts);
  const tagsLater = debounce(refreshTags, 500);
  const change = () => { touch(n); save(); };
  const tools = () => `<span class="lp-tools"><button type="button" data-del aria-label="Supprimer">🗑</button></span>`;
  const grip = '<button type="button" class="lp-grip" data-grip aria-label="Déplacer : glisser vers le haut ou le bas (ou flèches ↑ ↓ du clavier)" title="Glisser pour déplacer">⠿</button>';
  const partHTML = (p, i) => {
    const open = !closed.has(p.id), arrow = `<button type="button" class="blk-tg" data-tg aria-label="Déplier / replier" aria-expanded="${open}">${open ? '▾' : '▸'}</button>`;
    if (p.k === 'cl') {
      const its = clReal(p.items);
      return `<section class="lp lp-cl" data-id="${p.id}"><div class="lp-head">${grip}${arrow}<span class="cl-mark" aria-hidden="true">☑️</span>
        <input type="text" class="lp-title" value="${esc(p.title)}" placeholder="Check-liste…" aria-label="Nom de la check-liste"><span class="meta cl-count">${its.filter(x => x.done).length}/${its.length}</span>${tools(i)}</div>
        ${open ? '<div class="lp-body clbody"></div>' : ''}</section>`;
    }
    if (p.k === 'blk') {
      return `<section class="lp lp-blk" data-id="${p.id}"><div class="lp-head">${grip}${arrow}<input type="text" class="lp-title" value="${esc(p.title)}" placeholder="Titre du bloc…" aria-label="Titre du bloc">${tools(i)}</div>
        ${open ? Rich.editor(p.html, p.text, 'Texte du bloc… (#thème pour classer)', 'lp-rte') : ''}</section>`;
    }
    const only = parts.length === 1;   // seul morceau de texte : grande zone d'accueil ; sinon une simple ligne qui grandit avec son texte
    return `<div class="lp lp-seg" data-id="${p.id}">${Rich.editor(p.html, p.text, only ? 'Écris ici… (#thème pour classer)' : '', 'lp-seg-rte' + (only ? ' only' : ''))}</div>`;
  };
  const draw = () => {
    box.innerHTML = `<div class="lp-add"><button type="button" data-add="blk">＋ Bloc</button><button type="button" data-add="cl">＋ Check-liste</button></div>
      <div class="lp-zone">${parts.map((p, i) => (isWidget(p) && (i === 0 || isWidget(parts[i - 1])) ? `<button type="button" class="lp-gap" data-gap="${i}" aria-label="Ajouter du texte ici" title="Ajouter du texte ici"></button>` : '') + partHTML(p, i)).join('')}</div>`;
    $$('.lp', box).forEach(el => {
      const p = parts.find(x => x.id === el.dataset.id), i = parts.indexOf(p);
      const rte = $('.rte', el);
      if (rte) rte.oninput = e => { Rich.bind(p, 'text', 'html', e.target); change(); tagsLater(); };
      if (!isWidget(p)) return;
      const title = $('.lp-title', el);
      title.oninput = e => { p.title = e.target.value; change(); tagsLater(); };
      $('[data-tg]', el).onclick = () => { closed.has(p.id) ? closed.delete(p.id) : closed.add(p.id); draw(); };
      dragWidget($('[data-grip]', el), el, p);
      $('[data-del]', el).onclick = () => withUndo(p.k === 'cl' ? 'Check-liste supprimée' : 'Bloc supprimé', () => { removeWidget(parts.indexOf(p)); touch(n); draw(); });
      const host = $('.clbody', el);
      if (host) {   // l'intérieur est l'éditeur de check-liste habituel (1/2/3 colonnes, blocs de texte cochables, déplacer…), à la hauteur de son contenu
        const cnt = $('.cl-count', el);
        const pn = { id: p.id, type: 'checklist', fav: false, keep: 'never', fit: true, get title() { return p.title; }, get data() { return p; },
          get updatedAt() { return n.updatedAt; },
          set updatedAt(v) { n.updatedAt = v; const rl = clReal(p.items); cnt.textContent = `${rl.filter(i2 => i2.done).length}/${rl.length}`; } };
        bodyChecklist(host, pn);
      }
    });
    // le curseur est lu dès l'appui (avant que le bouton ne prenne le focus) ; l'éditeur garde sa sélection
    let snap;
    // fine bande entre deux éléments (ou au-dessus du premier) : y ajouter une ligne de texte
    $$('[data-gap]', box).forEach(g => (g.onclick = () => {
      const seg = newSeg(); parts.splice(+g.dataset.gap, 0, seg); change(); draw();
      const ed = $(`.lp[data-id="${seg.id}"] .rte`, box); if (ed) ed.focus();
    }));
    $$('[data-add]', box).forEach(b => {
      b.addEventListener('pointerdown', () => { snap = readCaret(); });
      b.addEventListener('mousedown', e => e.preventDefault());
      b.onclick = () => { const c = snap !== undefined ? snap : readCaret(); snap = undefined; addWidget(b.dataset.add, c); };
    });
  };
  /** Où est le curseur ? { i: indice du texte, k: nombre de lignes avant le curseur (ligne courante comprise) } ; null si le curseur n'est pas sur une ligne de texte. */
  function readCaret() {
    const ae = document.activeElement, el = ae && box.contains(ae) ? ae.closest('.lp-seg') : null;   // seul le texte compte : un titre de bloc sélectionné ne change rien
    if (!el) return null;
    const i = parts.findIndex(x => x.id === el.dataset.id); if (i < 0) return null;
    const sel = getSelection(), rte = $('.rte', el);
    if (!rte || !sel.rangeCount || !rte.contains(sel.anchorNode)) return { i, k: 0 };
    const r = document.createRange(); r.selectNodeContents(rte); r.setEnd(sel.anchorNode, sel.anchorOffset);
    const tmp = document.createElement('div'); tmp.appendChild(r.cloneContents());
    const h = Core.cleanHtml(tmp.innerHTML), before = htmlLines(h, Core.htmlText(h)).length;
    return { i, k: !h ? 1 : before + (/<br>\s*$/.test(h) ? 1 : 0) };   // début de ligne 1 : on est sur la ligne 1
  }
  /** Nouveau bloc / check-liste : tout en haut de la zone, sauf si le curseur est sur une ligne de texte : juste après cette ligne. */
  function addWidget(k, caret) {
    const w = k === 'cl' ? { id: uid(), k, title: '', items: [], cols: 2 } : { id: uid(), k, title: '', text: '' };
    if (!caret) {
      parts.unshift(w);
    } else {                                // coupe le texte après la ligne du curseur
      const p = parts[caret.i], lines = htmlLines(p.html, p.text), cut = Math.min(caret.k, lines.length);
      const b = newSeg(); setSeg(b, joinLines(lines.slice(cut))); setSeg(p, joinLines(lines.slice(0, cut)));
      parts.splice(caret.i + 1, 0, w, b);   // (un texte vide est retiré par normalizeParts : rien au-dessus ou rien après)
    }
    normalizeParts(parts); change(); draw();
    const el = $(`.lp[data-id="${w.id}"]`, box), f = el && $('.lp-title', el); if (f) f.focus();
    if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (!caret) window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  /** Supprime un widget ; les deux textes qui l'entouraient n'en font plus qu'un. */
  function removeWidget(i) {
    parts.splice(i, 1);
    const a = parts[i - 1], b = parts[i];
    if (a && b && !isWidget(a) && !isWidget(b)) { setSeg(a, joinLines([...htmlLines(a.html, a.text), ...htmlLines(b.html, b.text)])); parts.splice(i, 1); }
  }
  /** Rectangles (haut / bas, en px écran) des lignes d'un éditeur en direct — mêmes lignes que htmlLines. */
  function lineRects(root) {
    const rows = []; let cur = null;
    const rectOf = nds => {
      let t = Infinity, b = -Infinity;
      nds.forEach(nd => {
        const rg = document.createRange(); rg.selectNode(nd);
        [...rg.getClientRects()].forEach(r => { if (r.height) { t = Math.min(t, r.top); b = Math.max(b, r.bottom); } });
      });
      return t === Infinity ? null : { top: t, bottom: b };
    };
    const flush = () => { if (cur) { rows.push(cur); cur = null; } };
    root.childNodes.forEach(nd => {
      const tag = nd.nodeType === 1 ? nd.tagName : '';
      if (tag === 'BR') { (cur = cur || []).push(nd); flush(); }
      else if (tag === 'UL' || tag === 'OL') { flush(); [...nd.children].forEach(li => rows.push([li])); }
      else if (tag === 'DIV' || tag === 'P') { flush(); rows.push([nd]); }
      else (cur = cur || []).push(nd);
    });
    flush();
    const rr = rows.map(rectOf), out = []; let last = root.getBoundingClientRect().top + 4;
    rr.forEach(r => { if (r) { out.push(r); last = r.bottom; } else out.push({ top: last, bottom: last + 20 }); });   // ligne vide sans rectangle
    return out;
  }
  /** Tous les endroits où un élément peut être déposé : { y (écran), type:'w'|'t', ref, after | k }. */
  function dropSlots(skipId) {
    const slots = [];
    parts.forEach(p => {
      if (p.id === skipId) return;
      const el = $(`.lp[data-id="${p.id}"]`, box); if (!el) return;
      if (isWidget(p)) { const r = el.getBoundingClientRect(); slots.push({ y: r.top, type: 'w', ref: p, after: false }, { y: r.bottom, type: 'w', ref: p, after: true }); return; }
      const ed = $('.rte', el), rects = lineRects(ed), n2 = htmlLines(p.html, p.text).length;
      if (!rects.length) { slots.push({ y: ed.getBoundingClientRect().top + 2, type: 't', ref: p, k: 0 }); return; }
      rects.forEach((r, k) => slots.push({ y: r.top, type: 't', ref: p, k }));
      slots.push({ y: rects[rects.length - 1].bottom, type: 't', ref: p, k: Math.max(n2, rects.length) });
    });
    return slots;
  }
  /** Dépose le widget d'indice i à l'endroit décrit par `slot` (le texte est coupé entre deux lignes si besoin). */
  function dropWidget(i, slot) {
    const w = parts[i]; parts.splice(i, 1);
    const j = parts.indexOf(slot.ref);
    if (j < 0) { parts.splice(i, 0, w); return; }
    if (slot.type === 'w') parts.splice(slot.after ? j + 1 : j, 0, w);
    else {
      const seg = slot.ref, lines = htmlLines(seg.html, seg.text), k = Math.min(slot.k, lines.length);
      if (k <= 0) parts.splice(j, 0, w);
      else if (k >= lines.length) parts.splice(j + 1, 0, w);
      else { const b = newSeg(); setSeg(b, joinLines(lines.slice(k))); setSeg(seg, joinLines(lines.slice(0, k))); parts.splice(j + 1, 0, w, b); }
    }
    normalizeParts(parts); change(); draw();
  }
  /** Poignée ⠿ : glisser l'élément vers le haut / le bas ; un trait doré montre où il se posera (entre deux lignes de texte ou entre deux éléments). */
  function dragWidget(grip, el, p) {
    let y0 = 0, sy0 = 0, id = 0, slots = [], best = null, line = null, raf = 0, py = 0, on = false;
    const place = () => {
      const dy = py - y0 + (window.scrollY - sy0);
      el.style.transform = `translateY(${dy}px)`;
      best = null; let d = Infinity;
      slots.forEach(s => { const sy = s.y + (sy0 - window.scrollY), dd = Math.abs(sy - py); if (dd < d) { d = dd; best = s; best.sy = sy; } });
      if (best) { const z = $('.lp-zone', box).getBoundingClientRect(); Object.assign(line.style, { top: best.sy + 'px', left: z.left + 'px', width: z.width + 'px' }); }
    };
    const tick = () => {   // défilement automatique près du bord de l'écran
      if (!on) return;
      const top = ($('.topbar') && $('.topbar').offsetHeight || 60) + 40, bot = innerHeight - 90;
      if (py < top) window.scrollBy(0, -14); else if (py > bot) window.scrollBy(0, 14);
      place(); raf = requestAnimationFrame(tick);
    };
    grip.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      e.preventDefault();
      y0 = py = e.clientY; sy0 = window.scrollY; id = e.pointerId; on = true;
      slots = dropSlots(p.id);
      try { grip.setPointerCapture(id); } catch (x) { /* ignoré */ }
      el.classList.add('dragging'); document.body.classList.add('lp-dragging');
      line = document.createElement('div'); line.className = 'lp-dropline'; document.body.appendChild(line);
      place(); raf = requestAnimationFrame(tick);
    });
    grip.addEventListener('pointermove', e => { if (on) { py = e.clientY; place(); } });
    const end = ev => {
      if (!on) return; on = false; cancelAnimationFrame(raf);
      try { grip.releasePointerCapture(id); } catch (x) { /* ignoré */ }
      el.classList.remove('dragging'); el.style.transform = ''; document.body.classList.remove('lp-dragging'); line.remove();
      if (ev.type === 'pointerup' && best && Math.abs(py - y0) > 4) dropWidget(parts.indexOf(p), best);
    };
    grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
    grip.addEventListener('contextmenu', e => e.preventDefault());
    grip.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); moveWidget(parts.indexOf(p), e.key === 'ArrowUp' ? -1 : 1); } });   // clavier : d'une ligne à la fois
  }
  /** Déplace un widget d'une ligne de texte (dir -1 : vers le haut, 1 : vers le bas) ; si le voisin est un autre widget, ils échangent leur place. */
  function moveWidget(i, dir) {
    const w = parts[i], prev = parts[i - 1], next = parts[i + 1];
    if (dir < 0) {
      if (!prev) return;
      if (isWidget(prev)) [parts[i], parts[i - 1]] = [prev, w];
      else {
        const lp = htmlLines(prev.html, prev.text); if (!lp.length) return;
        const u = lp.pop(); setSeg(prev, joinLines(lp));
        if (next && !isWidget(next)) setSeg(next, joinLines([u, ...htmlLines(next.html, next.text)]));
        else { const t = newSeg(); setSeg(t, joinLines([u])); parts.splice(i + 1, 0, t); }
      }
    } else {
      if (!next) return;
      if (isWidget(next)) [parts[i], parts[i + 1]] = [next, w];
      else {
        const ln = htmlLines(next.html, next.text); if (!ln.length) return;
        const u = ln.shift(); setSeg(next, joinLines(ln));
        if (prev && !isWidget(prev)) setSeg(prev, joinLines([...htmlLines(prev.html, prev.text), u]));
        else { const t = newSeg(); setSeg(t, joinLines([u])); parts.splice(i, 0, t); }
      }
    }
    normalizeParts(parts); change(); draw();
  }
  draw();
}
