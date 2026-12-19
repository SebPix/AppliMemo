/* Texte enrichi : éditeurs « .rte » (contenteditable) + barre de mise en forme dépliable (▾ dans le bandeau du haut).
 * Stockage : voir core.js (texte brut conservé + html nettoyé). Les commandes agissent sur l'éditeur actif (dernier touché). */
'use strict';

const Rich = (() => {
  const COLORS = [['Rouge', '#d32f2f'], ['Orange', '#ef6c00'], ['Or', '#b8860b'], ['Vert', '#2e7d32'], ['Bleu', '#1565c0'], ['Violet', '#6a1b9a'], ['Gris', '#757575']];
  const MARKS = [['Jaune', 'rgba(255,214,0,.5)'], ['Orange', 'rgba(255,152,0,.5)'], ['Vert', 'rgba(76,175,80,.45)'], ['Bleu', 'rgba(33,150,243,.4)'], ['Rose', 'rgba(233,30,99,.35)'], ['Gris', 'rgba(158,158,158,.5)']];
  const SIZES = [['Petit', 2], ['Normal', 3], ['Grand', 5], ['Très grand', 6]];
  const ALIGNS = [['⬅', 'Gauche', 'justifyLeft'], ['⬌', 'Centré', 'justifyCenter'], ['➡', 'Droite', 'justifyRight'], ['☰', 'Justifié', 'justifyFull']];

  /* ---------- Éditeur ---------- */
  const plainHtml = t => esc(t).replace(/\n/g, '<br>');
  /* ---------- Adresses web (https://… ou www.…) : reconnues comme des liens ---------- */
  const URL_RE = /(?:\bhttps?:\/\/|(?<![\w@.\/-])www\.)[^\s<>"'`]+/gi, URL_HINT = /https?:\/\/|www\./i, URL_OK = /^(?:https?:\/\/.{3,}|www\.[^\s.\/]+\.[^\s.\/])/i, URL_TAIL = /[.,;:!?)\]}»”’…]+$/;
  /** Transforme en liens les adresses http(s) et www. du texte de root (sauf dans un lien, un vocal ou un bouton date déjà là).
   *  caret : { node, off } = curseur, suivi à travers les découpes du texte. Renvoie true si quelque chose a changé. */
  function linkifyIn(root, caret) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (URL_HINT.test(n.data) && !(n.parentElement && n.parentElement.closest('a, [data-voc], [data-dt], [data-ls], script, style'))) nodes.push(n);
    }
    const cut = (t, at) => { const tail = t.splitText(at); if (caret && caret.node === t && caret.off > at) { caret.node = tail; caret.off -= at; } return tail; };
    let changed = false;
    nodes.forEach(t0 => {
      let t = t0;
      for (;;) {
        URL_RE.lastIndex = 0;
        const m = URL_RE.exec(t.data); if (!m) break;
        const url = m[0].replace(URL_TAIL, ''), href = Core.safeUrl(url);
        if (!href || !URL_OK.test(url)) { if (m.index + m[0].length >= t.data.length) break; t = cut(t, m.index + m[0].length); continue; }   // pas une adresse : on passe
        const mid = m.index ? cut(t, m.index) : t, rest = url.length < mid.data.length ? cut(mid, url.length) : null;
        const a = document.createElement('a'); a.setAttribute('href', href);
        mid.before(a); a.appendChild(mid); changed = true;
        if (!rest) break;
        t = rest;
      }
    });
    return changed;
  }
  /** html → html, adresses transformées en liens. */
  function linkify(html) {
    if (!URL_HINT.test(html)) return html;
    const doc = new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html');
    return linkifyIn(doc.body) ? doc.body.innerHTML : html;
  }
  /** Contenu à afficher : html mis en forme s'il correspond au texte brut, sinon le texte brut. */
  const content = (html, text) => linkify(Core.richOK(html, text || '') ? Core.cleanHtml(html) : plainHtml(text || ''));
  /** Balisage d'un éditeur riche (à placer dans un innerHTML). */
  const editor = (html, text, ph, cls = '') =>
    `<div class="rte ${cls} ${text || Core.hasWidget(html) ? '' : 'is-empty'}" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="true" data-ph="${esc(ph)}">${content(html, text)}</div>`;
  /** Lit un éditeur → { html, text } (html vide si ni texte ni élément ajouté). */
  function read(el) {
    const html = Core.cleanHtml(el.innerHTML), text = Core.htmlText(html), full = !!text || Core.hasWidget(html);
    el.classList.toggle('is-empty', !full);
    return { html: full ? html : '', text };
  }
  /** Affecte à obj[textKey] / obj[htmlKey] le contenu de l'éditeur (htmlKey absent si pas de mise en forme utile). */
  function bind(obj, textKey, htmlKey, el) {
    const v = read(el);
    obj[textKey] = v.text;
    if (v.html) obj[htmlKey] = v.html; else delete obj[htmlKey];
  }
  /** En écrivant : l'adresse devient un lien dès qu'on tape un espace ou Entrée derrière elle, ou qu'on la colle. */
  document.addEventListener('input', e => {
    const ed = e.target.closest && e.target.closest('.rte'), it = e.inputType;
    if (!ed || !it) return;
    if (!(it === 'insertParagraph' || it === 'insertLineBreak' || it === 'insertFromPaste' || it === 'insertFromDrop' || (it === 'insertText' && /^[\s\u00a0]$/.test(e.data || '')))) return;
    const sel = getSelection(), caret = sel.rangeCount && sel.isCollapsed && ed.contains(sel.anchorNode) ? { node: sel.anchorNode, off: sel.anchorOffset } : null;
    if (!linkifyIn(ed, caret)) return;
    if (caret && caret.node.isConnected) sel.collapse(caret.node, caret.off);
    ed.dispatchEvent(new Event('input', { bubbles: true }));   // enregistre le texte avec ses liens
  });
  /** Version lecture seule (PDF…) : bloc HTML sûr. */
  const view = (html, text) => `<div class="rich">${content(html, text)}</div>`;
  /** Ajoute des lignes de texte à la fin d'un champ en gardant sa mise en forme. */
  function append(obj, textKey, htmlKey, lines) {
    const had = obj[textKey] || '', ok = Core.richOK(obj[htmlKey], had);
    obj[textKey] = (had ? had + '\n' : '') + lines;
    if (ok) obj[htmlKey] = obj[htmlKey] + '<br>' + plainHtml(lines);
    else delete obj[htmlKey];
  }

  /* ---------- Éditeur actif et sélection ---------- */
  let active = null, saved = null;
  const hostOf = n => { const e = n && (n.nodeType === 1 ? n : n.parentElement); return e && e.closest ? e.closest('.rte') : null; };
  document.addEventListener('selectionchange', () => {
    const s = getSelection(); if (!s.rangeCount) return;
    const r = s.getRangeAt(0), h = hostOf(r.commonAncestorContainer);
    if (h) { active = h; saved = r.cloneRange(); }
  });
  document.execCommand('defaultParagraphSeparator', false, 'div');
  /* Coller : la mise en forme est reprise (gras, italique, souligné, couleur, surlignage, listes, liens, alignement…), nettoyée par la même
   * liste blanche que celle de l'enregistrement (Core.cleanHtml). On écarte ce qui n'a pas de sens ici : scripts, images, enregistrements vocaux,
   * et les valeurs « par défaut » d'une page web (texte noir ou blanc, fond blanc ou transparent, tailles en px) qui jureraient avec le thème. */
  const BLOCKS = 'h1,h2,h3,h4,h5,h6,blockquote,pre,section,article,header,footer,main,nav,aside,figure,figcaption,address,dl,dt,dd,table,thead,tbody,tfoot,tr,caption,details,summary,center';
  const rgbOf = v => { const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(v || ''); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null; };
  function tidyPasted(el) {
    const st = el.style; if (!st || !st.length) return;
    const c = rgbOf(st.color), bg = rgbOf(st.backgroundColor);
    if (c && (c[3] === 0 || c.slice(0, 3).every(x => x <= 40) || c.slice(0, 3).every(x => x >= 235))) st.removeProperty('color');
    if (bg && (bg[3] === 0 || bg.slice(0, 3).every(x => x >= 235))) st.removeProperty('background-color');
    if (st.fontSize && !/^(xx-small|x-small|small|medium|large|x-large|xx-large)$/.test(st.fontSize)) st.removeProperty('font-size');   // px, pt, % d'une page : pas la taille choisie ici
    if (st.fontWeight === 'normal' || st.fontWeight === '400') st.removeProperty('font-weight');
    if (st.fontStyle === 'normal') st.removeProperty('font-style');
    if (st.textDecorationLine === 'none' || st.textDecoration === 'none') { st.removeProperty('text-decoration'); st.removeProperty('text-decoration-line'); }
    if (!el.getAttribute('style')) el.removeAttribute('style');
  }
  /** html du presse-papiers → html sûr pour l'éditeur ('' : rien d'utile, on collera le texte brut). */
  function pastedHtml(raw) {
    if (!raw || !/<[a-z]/i.test(raw)) return '';
    const doc = new DOMParser().parseFromString(raw, 'text/html');   // jamais exécuté ni chargé : simple analyse
    doc.querySelectorAll('script,style,title,meta,link,template,noscript,object,embed,iframe,svg,img,picture,video,audio,canvas,input,button,select,textarea,[data-voc]').forEach(x => x.remove());
    doc.querySelectorAll(BLOCKS).forEach(x => {   // ces blocs deviennent des lignes (les titres : en gras)
      const d = doc.createElement('div'), head = /^h[1-6]$/i.test(x.tagName);
      if (x.getAttribute('align')) d.setAttribute('align', x.getAttribute('align'));
      if (x.style && x.style.textAlign) d.style.textAlign = x.style.textAlign;
      let box = d; if (head) { box = doc.createElement('b'); d.appendChild(box); }
      while (x.firstChild) box.appendChild(x.firstChild);
      x.replaceWith(d);
    });
    doc.querySelectorAll('td,th').forEach(x => { x.after(doc.createTextNode(' ')); });
    doc.body.querySelectorAll('*').forEach(tidyPasted);
    const html = Core.cleanHtml(doc.body.innerHTML.replace(/<!--[\s\S]*?-->/g, ''));
    return Core.htmlText(html).trim() || Core.hasWidget(html) ? html : '';
  }
  document.addEventListener('paste', e => {
    if (!hostOf(e.target)) return;
    e.preventDefault();
    const cb = e.clipboardData || window.clipboardData;
    let html = ''; try { html = pastedHtml(cb.getData('text/html')); } catch (x) { html = ''; }
    const ed = hostOf(e.target), sel = getSelection(), at = sel.rangeCount && sel.anchorNode;
    const inFold = !!(at && (at.nodeType === 1 ? at : at.parentElement).closest('[data-fold]'));
    if (html && inFold && html.includes('data-fold')) html = unfold(html);   // pas de fenêtre dans une fenêtre : ses lignes se collent telles quelles
    if (html) document.execCommand('insertHTML', false, html);
    else document.execCommand('insertText', false, cb.getData('text/plain'));
    if (html.includes('data-fold')) {   // collées dans une ligne, les lignes (et la fenêtre) s'y retrouvent emboîtées : on les remet à plat
      [...ed.children].forEach(p => { if (p.tagName === 'DIV' && !p.attributes.length && p.children.length && [...p.childNodes].every(n => n.nodeType === 1 && /^(DIV|UL|OL)$/.test(n.tagName))) p.replaceWith(...p.childNodes); });
      ed.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  /** Les fenêtres déroulantes d'un html collé deviennent de simples lignes. */
  function unfold(html) {
    const doc = new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html');
    doc.querySelectorAll('[data-fold]').forEach(f => f.replaceWith(...f.childNodes));
    return doc.body.innerHTML;
  }
  // Déposer : texte brut (le collage, lui, garde la mise en forme)
  document.addEventListener('drop', e => {
    if (!hostOf(e.target)) return;
    e.preventDefault();
    const t = e.dataTransfer && e.dataTransfer.getData('text/plain');
    if (t) { hostOf(e.target).focus(); document.execCommand('insertText', false, t); }
  });

  /* ---------- Puces : la couleur de la puce suit celle du texte, et inversement ----------
   * Ligne (puce à cocher, puce ou numéro) colorée en entier : data-col, qui colore la puce et le texte.
   * Une partie seulement : la puce prend cette couleur à l'affichage (--pc, non enregistré, voir tintBullets). */
  const LINES = 'li, [data-ck]';
  const lineColor = i => COLORS[i - 1][1];   // data-col : 1…7, dans l'ordre de la palette
  const uncolor = el => el.querySelectorAll('[style], font[color]').forEach(x => { if (x.matches(LINES)) return; x.style.color = ''; x.removeAttribute('color'); if (!x.getAttribute('style')) x.removeAttribute('style'); });
  /** Couleur de ligne (0 : aucune) : la puce et tout le texte. */
  function paintLine(el, i) {
    el.style.color = ''; el.style.removeProperty('--pc'); uncolor(el);
    if (!el.getAttribute('style')) el.removeAttribute('style');
    if (i) el.setAttribute('data-col', String(i)); else el.removeAttribute('data-col');
  }
  function tintBullets(root) {
    root.querySelectorAll(LINES).forEach(el => {
      let c = '';
      if (!el.hasAttribute('data-col')) {
        const x = [el, ...el.querySelectorAll('[style], font[color]')].find(n => (n === el || n.closest(LINES) === el) && (n.style.color || n.getAttribute('color')));
        if (x) c = x.style.color || x.getAttribute('color');
      }
      if (el.style.getPropertyValue('--pc') === c) return;
      if (c) el.style.setProperty('--pc', c); else { el.style.removeProperty('--pc'); if (!el.getAttribute('style')) el.removeAttribute('style'); }
    });
  }
  /** La partie de la ligne prise par la sélection. */
  function partIn(el, r) {
    const p = document.createRange(); p.selectNodeContents(el);
    if (r.compareBoundaryPoints(Range.START_TO_START, p) > 0) p.setStart(r.startContainer, r.startOffset);
    if (r.compareBoundaryPoints(Range.END_TO_END, p) < 0) p.setEnd(r.endContainer, r.endOffset);
    return p.toString().trim();
  }
  /** Après une couleur (i : 1…7) ou un « effacer la mise en forme » (i : 0) : les lignes entièrement prises suivent. */
  function colorLines(ed, r, i) {
    ed.querySelectorAll(LINES).forEach(el => {
      if (!r.intersectsNode(el)) return;
      const all = el.textContent.trim(), part = partIn(el, r);
      if (!i) { if (r.collapsed || part) paintLine(el, 0); }
      else if (part === all) paintLine(el, i);
    });
  }

  /** Puces / numéros sur une ligne VIDE d'une fenêtre déroulante : le navigateur les poserait sur la ligne du dessus ; on les crée nous-mêmes. */
  function listInFold(cmd) {
    const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return false;
    let n = s.anchorNode, el = n.nodeType === 1 ? n : n.parentElement;
    if (el.matches('[data-fold]')) el = el.childNodes[s.anchorOffset] || el;   // curseur posé « entre deux lignes »
    const fold = el.nodeType === 1 && el.closest('[data-fold]');
    if (!fold || el === fold || el.closest('li, [data-ck]')) return false;
    const line = el.closest('div');
    if (!line || line === fold || line.textContent || line.querySelector('[data-voc], ul, ol')) return false;
    const list = document.createElement(cmd === 'insertOrderedList' ? 'ol' : 'ul'), li = document.createElement('li');
    li.appendChild(document.createElement('br')); list.appendChild(li);
    line.textContent = ''; line.appendChild(list);
    const r = document.createRange(); r.setStart(li, 0); r.collapse(true); s.removeAllRanges(); s.addRange(r);
    return true;
  }

  function exec(cmd, val, css) {
    document.execCommand('styleWithCSS', false, css);
    if (/^insert(Un)?[Oo]rderedList$/.test(cmd) && listInFold(cmd)) return;
    if (cmd === 'hiliteColor' && !document.execCommand(cmd, false, val)) document.execCommand('backColor', false, val);
    else if (cmd !== 'hiliteColor') document.execCommand(cmd, false, val);
    const s = getSelection(); if (!s.rangeCount) return;
    const i = cmd === 'foreColor' ? COLORS.findIndex(c => c[1] === val) + 1 : 0;
    if (i || cmd === 'removeFormat') colorLines(active, s.getRangeAt(0), i);
  }

  /* ---------- Sélections multiples (⌘ + glisser ; Ctrl ailleurs que sur Mac) ----------
   * Les morceaux sont gardés en positions de caractères (la mise en forme ne change pas le texte) et surlignés par-dessus. */
  const multi = { ed: null, spans: [], down: null };
  const layer = document.createElement('div');
  layer.className = 'msel-layer'; layer.setAttribute('aria-hidden', 'true'); document.body.appendChild(layer);
  function offsetOf(ed, node, off) { const r = document.createRange(); r.selectNodeContents(ed); r.setEnd(node, off); return r.toString().length; }
  function rangeOf(ed, [a, b]) {
    const r = document.createRange(), walk = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    let at = 0, started = false;
    for (let t; (t = walk.nextNode());) {
      const end = at + t.length;
      if (!started && a < end) { r.setStart(t, a - at); started = true; }
      if (started && b <= end) { r.setEnd(t, b - at); return r; }
      at = end;
    }
    return null;
  }
  function paint() {
    layer.innerHTML = '';
    if (!multi.ed) return;
    if (!multi.ed.isConnected) return clearMulti();
    layer.style.zIndex = multi.ed.closest('.amelio') ? 75 : '';   // au-dessus du panneau Améliorations
    const box = multi.ed.getBoundingClientRect(), top = Math.max(box.top, $('.topbar').offsetHeight);
    multi.spans.forEach(span => {
      const r = rangeOf(multi.ed, span); if (!r) return;
      for (const q of r.getClientRects()) {
        if (q.bottom <= top || q.top >= box.bottom || !q.width) continue;
        const m = document.createElement('i');
        Object.assign(m.style, { left: q.left + 'px', top: Math.max(q.top, top) + 'px', width: q.width + 'px', height: (q.bottom - Math.max(q.top, top)) + 'px' });
        layer.appendChild(m);
      }
    });
  }
  const paintSoon = () => requestAnimationFrame(paint);
  function clearMulti() { multi.ed = null; multi.spans = []; layer.innerHTML = ''; }
  /** Ajoute la sélection courante (les morceaux qui se chevauchent sont réunis). */
  function addSelection(ed) {
    const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return false;
    const r = s.getRangeAt(0); if (!ed.contains(r.startContainer) || !ed.contains(r.endContainer)) return false;
    let a = offsetOf(ed, r.startContainer, r.startOffset), b = offsetOf(ed, r.endContainer, r.endOffset);
    if (a === b) return false;
    if (multi.ed !== ed) { multi.ed = ed; multi.spans = []; }
    multi.spans = multi.spans.filter(([x, y]) => { if (y <= a || x >= b) return true; a = Math.min(a, x); b = Math.max(b, y); return false; });
    multi.spans.push([a, b]); multi.spans.sort((p, q) => p[0] - q[0]);
    return true;
  }
  const withKey = e => e.metaKey || (e.ctrlKey && !/Mac/.test(navigator.platform));
  document.addEventListener('mousedown', e => {
    const ed = hostOf(e.target);
    if (!ed || e.button !== 0) return;
    if (!withKey(e)) return clearMulti();
    if (multi.ed && multi.ed !== ed) clearMulti();
    addSelection(ed);   // la sélection faite avant d'appuyer sur ⌘ compte aussi
    getSelection().removeAllRanges();   // sinon, appuyer sur un texte déjà sélectionné le ferait glisser
    multi.down = { ed, x: e.clientX, y: e.clientY };
  }, true);
  document.addEventListener('mouseup', e => {
    const d = multi.down; multi.down = null;
    if (!d) return;
    setTimeout(() => {
      if (!addSelection(d.ed) && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4 && multi.ed === d.ed) {   // ⌘ + clic sur un morceau : le retirer
        const c = document.caretRangeFromPoint ? document.caretRangeFromPoint(d.x, d.y) : null;
        if (c && d.ed.contains(c.startContainer)) { const at = offsetOf(d.ed, c.startContainer, c.startOffset); multi.spans = multi.spans.filter(([a, b]) => at < a || at > b); }
      }
      paint();
    }, 0);
  }, true);
  window.addEventListener('scroll', paint, true);
  window.addEventListener('resize', paint);
  window.addEventListener('hashchange', clearMulti);
  new ResizeObserver(paintSoon).observe($('.topbar'));
  new MutationObserver(() => { if (multi.ed && !multi.ed.isConnected) clearMulti(); }).observe($('#app'), { childList: true, subtree: true });   // page redessinée
  const TOGGLES = { b: 'bold', i: 'italic', u: 'underline' };
  document.addEventListener('keydown', e => {
    if (!multi.spans.length || ['Meta', 'Control', 'Shift', 'Alt', 'CapsLock'].includes(e.key)) return;
    const cmd = withKey(e) && TOGGLES[e.key.toLowerCase()];
    if (cmd) { e.preventDefault(); return run(cmd, null, false); }
    if (!withKey(e) || ['x', 'v', 'z'].includes(e.key.toLowerCase())) clearMulti();   // on écrit : les morceaux ne veulent plus rien dire
  }, true);

  function run(cmd, val, css = true) {
    if (!active || !document.contains(active)) { toast('Touche d’abord un texte à mettre en forme.'); return; }
    const s = getSelection(), many = multi.ed === active && multi.spans.length;
    active.focus({ preventScroll: !!many });
    if (many) {
      const spans = multi.spans.slice(), pick = span => { const r = rangeOf(active, span); if (r) { s.removeAllRanges(); s.addRange(r); } return !!r; };
      // gras, italique, souligné : tous les morceaux finissent pareil (retirés seulement s'ils l'avaient tous)
      const toggle = ['bold', 'italic', 'underline'].includes(cmd);
      const on = toggle ? spans.map(x => pick(x) && document.queryCommandState(cmd)) : [], all = on.every(Boolean);
      spans.forEach((span, i) => { if ((!toggle || on[i] === all) && pick(span)) exec(cmd, val, css); });
    } else {
      if (saved && !(s.rangeCount && active.contains(s.getRangeAt(0).commonAncestorContainer))) { s.removeAllRanges(); s.addRange(saved); }   // la sélection en place prime : « saved » peut avoir un temps de retard
      exec(cmd, val, css);
    }
    active.dispatchEvent(new Event('input', { bubbles: true }));
    if (s.rangeCount) saved = s.getRangeAt(0).cloneRange();
    if (many) paintSoon();
  }

  /* ---------- Barre de mise en forme ---------- */
  const swatch = (c, label, i) => `<button class="sw" data-i="${i}" style="background:${c}" aria-label="${esc(label)}"></button>`;
  const POPS = {
    size: { html: SIZES.map(([l], i) => `<button data-i="${i}">${l}</button>`).join(''), fn: i => run('fontSize', SIZES[i][1]) },
    color: { html: COLORS.map(([l, c], i) => swatch(c, l, i)).join(''), fn: i => run('foreColor', COLORS[i][1]) },
    mark: { html: MARKS.map(([l, c], i) => swatch(c, 'Surlignage ' + l, i)).join('') + '<button data-i="-1">Sans surlignage</button>',
      fn: i => run('hiliteColor', i < 0 ? 'rgba(0,0,0,0)' : MARKS[i][1]) },
    align: { html: ALIGNS.map(([ic, l], i) => `<button data-i="${i}"><span>${ic}</span> ${l}</button>`).join(''), fn: i => run(ALIGNS[i][2], null, false) },
  };
  const BTN = {
    bold: ['<b>G</b>', 'Gras'], italic: ['<i>I</i>', 'Italique'], underline: ['<u>S</u>', 'Souligné'],
    size: ['Aa', 'Taille'], color: ['<b style="color:#d32f2f">A</b>', 'Couleur'], mark: ['🖍', 'Surlignage'], align: ['☰', 'Alignement'],
    insertUnorderedList: ['•', 'Puces'], insertOrderedList: ['1.', 'Numéros'], removeFormat: ['⌫', 'Effacer la mise en forme'],
  };
  /* Deux lignes : 1 = gras → surlignage ; 2 = alignement → effacer la mise en forme. */
  const ROWS = [
    ['bold', 'italic', 'underline', '|', 'size', 'color', 'mark'],
    ['align', '|', 'insertUnorderedList', 'insertOrderedList', '|', 'removeFormat'],
  ];
  const SKIP_FOCUS = '.fmt-strip, .fmt-host, .fmt-bar, .fmt-pop';
  const UP1 = 24, UP2 = 64, DOWN1 = 24, DOWN2 = 64;   // seuils de glissement (px)
  /** Deux lignes rétractables, défilables horizontalement, chacune avec une poignée à gauche :
   *   - glisser une poignée vers le haut rétracte sa ligne (poignée de la ligne 2, plus haut encore : les deux lignes) ;
   *   - quand tout est rétracté, on déploie par la « commande » : glisser vers le bas fait réapparaître la ligne 1, puis la ligne 2 en glissant plus loin ;
   *   - glisser une poignée vers le bas fait réapparaître les lignes rétractées.
   *  La commande est soit une fine zone « glisse vers le bas » ajoutée sous les lignes, soit l'onglet `tab` (bande du haut),
   *  qui reste visible : un toucher y déploie les deux lignes, ou rétracte tout.
   *  `rows` : html des 2 lignes ; `key` : clé localStorage des lignes visibles ; `def` : état initial (« 11 » = les deux) ; `onChange` : à chaque changement. */
  function mountRows(host, rows, { key, def = '11', tab = null, label = '', onChange }) {
    let v = def;
    try { const s = localStorage.getItem(key); if (/^[01]+$/.test(s || '') && s.length === rows.length) v = s; } catch (e) { /* ignoré */ }
    let shown = rows.map((_, i) => v[i] === '1');
    host.classList.add('fmt-host'); host.setAttribute('role', 'toolbar'); host.setAttribute('aria-label', label);
    host.innerHTML = rows.map((row, r) => `<div class="fmt-row" data-r="${r}"><div class="fmt-grip" data-r="${r}" role="separator" aria-label="Glisser vers le haut pour rétracter cette ligne, vers le bas pour afficher les lignes cachées"></div><div class="fmt-bar" data-r="${r}">${row}</div></div>`).join('')
      + (tab ? '' : `<div class="fmt-reveal" role="button" tabindex="0" aria-label="Afficher : ${esc(label)} (glisser vers le bas)"><i aria-hidden="true"></i><span>${esc(label)}</span></div>`);
    const rowEls = [...host.querySelectorAll('.fmt-row')], reveal = host.querySelector('.fmt-reveal'), handle = tab || reveal;
    function apply(st, save) {
      shown = st.slice();
      rowEls.forEach((el, i) => { el.classList.toggle('off', !shown[i]); el.setAttribute('aria-hidden', String(!shown[i])); if (shown[i]) el.removeAttribute('inert'); else el.setAttribute('inert', ''); });
      const none = !shown.some(Boolean);
      host.classList.toggle('all-off', none);
      if (tab) { tab.classList.toggle('open', !none); tab.setAttribute('aria-expanded', String(!none)); }
      else { reveal.hidden = !none; if (host.parentElement) host.parentElement.classList.toggle('fmt-allhidden', none); }
      if (onChange) onChange(none, save);
      host.dispatchEvent(new CustomEvent('fmtlayout', { bubbles: true }));   // la hauteur de la barre change : la page doit suivre (voir updateTop)
      if (save) { try { localStorage.setItem(key, shown.map(x => (x ? '1' : '0')).join('')); } catch (e) { /* ignoré */ } }
    }
    const toggle = () => { const open = !shown.some(Boolean); apply(shown.map(() => open), true); };
    /** Glissement sur une poignée (r = 0 / 1) ou sur la commande (r = -1). */
    function drag(el, r) {
      let y0 = null, init = null, id = 0, moved = false;
      el.addEventListener('pointerdown', e => {
        if (e.button > 0) return;
        y0 = e.clientY; init = shown.slice(); id = e.pointerId; moved = false;
        try { el.setPointerCapture(id); } catch (x) { /* ignoré */ }
      });
      el.addEventListener('pointermove', e => {
        if (y0 === null) return;
        const dy = e.clientY - y0, st = init.slice();
        if (Math.abs(dy) > 6) moved = true;
        if (dy <= -UP1 && r >= 0 && init[r]) { st[r] = false; if (r === 1 && dy <= -UP2) st[0] = false; }
        else if (dy >= DOWN1) {
          const hid = init.map((_, i) => i).filter(i => !init[i]);
          if (hid.length) st[hid[0]] = true;
          if (dy >= DOWN2 && hid.length > 1) st[hid[1]] = true;
        }
        if (st.some((x, i) => x !== shown[i])) apply(st, false);
      });
      const end = e => { if (y0 === null) return; y0 = null; try { el.releasePointerCapture(id); } catch (x) { /* ignoré */ } if (!moved && r < 0 && e.type === 'pointerup') toggle(); else apply(shown, true); };
      el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    }
    host.querySelectorAll('.fmt-grip').forEach(g => drag(g, +g.dataset.r));
    drag(handle, -1);
    handle.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    apply(shown, false);
    return { setOpen: open => apply(shown.map(() => !!open), false) };   // déployer / rétracter tout, sans changer la mémoire de l'appareil
  }
  /** Monte la barre de mise en forme dans `host` (+ sa fenêtre de choix `pop`). Plusieurs barres possibles : la principale (#fmt-bar, onglet `tab`) et celle d'Améliorations. */
  function mountBar(host, pop, key, tab) {
    let popFor = '';
    const closePopup = () => { pop.hidden = true; popFor = ''; };
    const rows = mountRows(host, ROWS.map(row => row.map(id => (id === '|' ? '<i class="vsep"></i>' : `<button type="button" data-c="${id}"><span>${BTN[id][0]}</span>${BTN[id][1]}</button>`)).join('')),
      { key, tab, label: 'Mise en forme', onChange: (none, save) => { if (!none || save) closePopup(); } });

    function openPopup(kind, btn) {
      if (popFor === kind) return closePopup();
      popFor = kind; pop.innerHTML = POPS[kind].html; pop.hidden = false;
      const par = pop.offsetParent, base = par && par !== document.body ? par.getBoundingClientRect().left : 0;
      const r = btn.getBoundingClientRect(), pw = pop.offsetWidth, room = par ? par.clientWidth : innerWidth;
      pop.style.left = Math.max(6, Math.min(r.left - base, room - pw - 6)) + 'px';
    }
    document.addEventListener('pointerdown', e => { if (!host.contains(e.target) && !pop.contains(e.target)) closePopup(); });
    host.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const c = b.dataset.c;
      if (POPS[c]) return openPopup(c, b);
      closePopup(); run(c, null, false);
    });
    pop.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const k = popFor; closePopup(); POPS[k].fn(+b.dataset.i);
    });
    return { close: closePopup, setOpen: rows.setOpen };
  }
  // Ne pas voler le focus à l'éditeur (sinon la sélection est perdue)
  document.addEventListener('mousedown', e => { if (e.target.closest(SKIP_FOCUS)) e.preventDefault(); });
  /** Les trois bandes de la page (fmt : Mise en forme, add : Ajouts, view : Affichage), chacune { setOpen(bool) } ; add et view s'inscrivent à leur chargement. */
  const bars = { fmt: mountBar($('#fmt-bar'), $('#fmt-pop'), 'applimemo2.fmt.rows', $('#ft-fmt')) };

  return { bars, editor, read, bind, view, append, content, mountBar, mountRows, paintLine, lineColor, tintBullets };
})();
