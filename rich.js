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
  /** Contenu à afficher : html mis en forme s'il correspond au texte brut, sinon le texte brut. */
  const content = (html, text) => (Core.richOK(html, text || '') ? Core.cleanHtml(html) : plainHtml(text || ''));
  /** Balisage d'un éditeur riche (à placer dans un innerHTML). */
  const editor = (html, text, ph, cls = '') =>
    `<div class="rte ${cls} ${text ? '' : 'is-empty'}" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="true" data-ph="${esc(ph)}">${content(html, text)}</div>`;
  /** Lit un éditeur → { html, text } (html vide si pas de texte). */
  function read(el) {
    const html = Core.cleanHtml(el.innerHTML), text = Core.htmlText(html);
    el.classList.toggle('is-empty', !text);
    return { html: text ? html : '', text };
  }
  /** Affecte à obj[textKey] / obj[htmlKey] le contenu de l'éditeur (htmlKey absent si pas de mise en forme utile). */
  function bind(obj, textKey, htmlKey, el) {
    const v = read(el);
    obj[textKey] = v.text;
    if (v.html) obj[htmlKey] = v.html; else delete obj[htmlKey];
  }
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
  // Coller / déposer : texte brut uniquement (pas de HTML venu d'ailleurs)
  document.addEventListener('paste', e => {
    if (!hostOf(e.target)) return;
    e.preventDefault();
    document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain'));
  });
  document.addEventListener('drop', e => {
    if (!hostOf(e.target)) return;
    e.preventDefault();
    const t = e.dataTransfer && e.dataTransfer.getData('text/plain');
    if (t) { hostOf(e.target).focus(); document.execCommand('insertText', false, t); }
  });

  function run(cmd, val, css = true) {
    if (!active || !document.contains(active)) { toast('Touche d’abord un texte à mettre en forme.'); return; }
    active.focus();
    const s = getSelection();
    if (saved) { s.removeAllRanges(); s.addRange(saved); }
    document.execCommand('styleWithCSS', false, css);
    if (cmd === 'hiliteColor' && !document.execCommand(cmd, false, val)) document.execCommand('backColor', false, val);
    else if (cmd !== 'hiliteColor') document.execCommand(cmd, false, val);
    active.dispatchEvent(new Event('input', { bubbles: true }));
    if (s.rangeCount) saved = s.getRangeAt(0).cloneRange();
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
  const SKIP_FOCUS = '.fmt-host, .fmt-bar, .fmt-pop';
  const UP1 = 24, UP2 = 64, DOWN1 = 24, DOWN2 = 64;   // seuils de glissement (px)
  /** Monte la barre de mise en forme dans `host` (+ sa fenêtre de choix `pop`). Plusieurs barres possibles : la principale (#fmt-bar) et celle d'Améliorations.
   *  Deux lignes défilables horizontalement, chacune avec une poignée à gauche :
   *   - glisser une poignée vers le haut rétracte sa ligne (poignée de la ligne 2, plus haut encore : les deux lignes) ;
   *   - quand tout est rétracté, une fine zone « glisse vers le bas » fait réapparaître la ligne 1, puis la ligne 2 en glissant plus loin ;
   *   - glisser une poignée vers le bas fait réapparaître les lignes rétractées.
   *  `key` : clé localStorage où mémoriser les lignes visibles (« 11 » par défaut = les deux). */
  function mountBar(host, pop, key) {
    let popFor = '', shown = [true, true];
    try { const v = localStorage.getItem(key); if (/^[01]{2}$/.test(v || '')) shown = [v[0] === '1', v[1] === '1']; } catch (e) { /* ignoré */ }
    host.classList.add('fmt-host'); host.setAttribute('role', 'toolbar'); host.setAttribute('aria-label', 'Mise en forme du texte');
    host.innerHTML = ROWS.map((row, r) => `<div class="fmt-row" data-r="${r}"><div class="fmt-grip" data-r="${r}" role="separator" aria-label="Glisser vers le haut pour rétracter cette ligne, vers le bas pour afficher les lignes cachées"></div><div class="fmt-bar" data-r="${r}">${
      row.map(id => (id === '|' ? '<i class="vsep"></i>' : `<button type="button" data-c="${id}"><span>${BTN[id][0]}</span>${BTN[id][1]}</button>`)).join('')}</div></div>`).join('')
      + '<div class="fmt-reveal" role="button" tabindex="0" aria-label="Afficher la mise en forme (glisser vers le bas)"><i aria-hidden="true"></i><span>Mise en forme</span></div>';
    const rowEls = [...host.querySelectorAll('.fmt-row')], reveal = host.querySelector('.fmt-reveal');
    const closePopup = () => { pop.hidden = true; popFor = ''; };
    function apply(st, save) {
      shown = st.slice();
      rowEls.forEach((el, i) => { el.classList.toggle('off', !shown[i]); el.setAttribute('aria-hidden', String(!shown[i])); if (shown[i]) el.removeAttribute('inert'); else el.setAttribute('inert', ''); });
      const none = !shown[0] && !shown[1];
      reveal.hidden = !none;
      host.classList.toggle('all-off', none);
      if (host.parentElement) host.parentElement.classList.toggle('fmt-allhidden', none);
      if (!none || save) closePopup();
      host.dispatchEvent(new CustomEvent('fmtlayout', { bubbles: true }));   // la hauteur de la barre change : la page doit suivre (voir updateTop)
      if (save) { try { localStorage.setItem(key, shown.map(x => (x ? '1' : '0')).join('')); } catch (e) { /* ignoré */ } }
    }
    /** Glissement sur une poignée (r = 0 / 1) ou sur la zone « glisse vers le bas » (r = -1). */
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
          const hid = [0, 1].filter(i => !init[i]);
          if (hid.length) st[hid[0]] = true;
          if (dy >= DOWN2 && hid.length > 1) st[hid[1]] = true;
        }
        if (st[0] !== shown[0] || st[1] !== shown[1]) apply(st, false);
      });
      const end = () => { if (y0 === null) return; y0 = null; try { el.releasePointerCapture(id); } catch (x) { /* ignoré */ } apply(shown, true); if (!moved && r < 0) apply([true, true], true); };
      el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    }
    host.querySelectorAll('.fmt-grip').forEach(g => drag(g, +g.dataset.r));
    drag(reveal, -1);
    reveal.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); apply([true, true], true); } });
    apply(shown, false);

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
    return { close: closePopup };
  }
  // Ne pas voler le focus à l'éditeur (sinon la sélection est perdue)
  document.addEventListener('mousedown', e => { if (e.target.closest(SKIP_FOCUS)) e.preventDefault(); });
  mountBar($('#fmt-bar'), $('#fmt-pop'), 'applimemo2.fmt.rows');

  return { editor, read, bind, view, append, content, mountBar };
})();
