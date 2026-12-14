/* Améliorations : bloc-notes latéral, propre à chaque page de l'appli.
 *  - Activé / désactivé par le bouton « Améliorations » de la page d'accueil (MENU), à droite de « ＋ Créer ».
 *  - Activé : une languette verticale (80 % de la hauteur) reste visible sur toutes les pages, sans exception.
 *    Un clic la déploie de gauche à droite en une large fenêtre de texte ; ✕ (ou un nouveau clic sur la languette) la rétracte.
 *  - Le texte est mémorisé par page (clé = adresse de la page, ex. #/memos/type/divers) : en changeant de page, on change de texte.
 *  - Texte mis en forme (gras, puces, couleurs… : barre propre à la fenêtre, voir Rich.mountBar) : texte brut dans AM_NOTES_KEY, html nettoyé dans AM_HTML_KEY.
 *  - Bouton « Récap » de l'en-tête : liste TOUTES les notes Améliorations, classées par page (modifiables sur place) ; un clic sur le titre d'une page y mène.
 *  - Stockage : localStorage de cet appareil (non synchronisé) ; inclus dans les exports JSON (voir ameliExport / ameliImport). */
'use strict';
const AM_ON_KEY = 'applimemo2.amelio.on', AM_NOTES_KEY = 'applimemo2.amelio.notes', AM_HTML_KEY = 'applimemo2.amelio.html';
const amStore = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
const amMap = k => { try { const o = JSON.parse(amStore.get(k)); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
const amNotes = () => amMap(AM_NOTES_KEY), amHtmls = () => amMap(AM_HTML_KEY);
/** Enregistre texte + html d'une page (texte vide : tout est retiré). */
function amSave(key, text, html) {
  const n = amNotes(), h = amHtmls();
  if (text.trim()) { n[key] = text; if (html) h[key] = html; else delete h[key]; } else { delete n[key]; delete h[key]; }
  amStore.set(AM_NOTES_KEY, JSON.stringify(n)); amStore.set(AM_HTML_KEY, JSON.stringify(h));
}
// une note ouverte depuis un classeur garde la même note Améliorations qu'ailleurs
const amKey = () => { let h = location.hash || '#/menu'; try { h = decodeURIComponent(h); } catch (e) { /* ignoré */ } return h.replace(/^#\/classeur\/[^/]+\/note\//, '#/note/'); };
let amOn = amStore.get(AM_ON_KEY) === '1', amOpen = false, amShownKey = null, amRecap = false;

const ameliIsOn = () => amOn;
function ameliToggle() {
  amOn = !amOn;
  if (amOn) amStore.set(AM_ON_KEY, '1'); else { amStore.del(AM_ON_KEY); amOpen = false; }
  ameliApply();
  $$('.menu-amelio').forEach(b => { b.classList.toggle('on', amOn); b.setAttribute('aria-pressed', String(amOn)); });
  return amOn;
}

function ameliEl() {
  let el = $('#amelio');
  if (el) return el;
  el = document.createElement('aside');
  el.id = 'amelio'; el.className = 'amelio'; el.hidden = true;
  el.innerHTML = `<div class="am-bar"><button type="button" class="am-tab" aria-label="Améliorations de cette page" aria-expanded="false"><span>Améliorations</span></button>
      <button type="button" class="am-off" aria-label="Désactiver Améliorations" title="Désactiver Améliorations">💡</button></div>
    <div class="am-panel"><div class="am-head"><strong class="am-title"></strong><button type="button" class="am-recap-btn" aria-pressed="false" title="Récap : toutes les notes Améliorations, par page">📋 Récap</button><button type="button" class="am-close" aria-label="Rétracter la fenêtre Améliorations">✕</button></div>
      <div class="am-fmtwrap"><div class="am-fmt"></div><div class="fmt-pop am-pop" hidden></div></div>
      <div class="rte am-text is-empty" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="true" data-ph="Améliorations à apporter à cette page…"></div>
      <div class="am-recap" hidden></div></div>`;
  document.body.appendChild(el);
  Rich.mountBar($('.am-fmt', el), $('.am-pop', el), 'applimemo2.amelio.fmt.rows');
  $('.am-tab', el).onclick = () => { amOpen = !amOpen; ameliApply(); if (amOpen && !amRecap) $('.am-text', el).focus(); };
  $('.am-off', el).onclick = () => { if (amOn) ameliToggle(); };   // ampoule : désactive « Améliorations » (se réactive depuis l'accueil)
  $('.am-close', el).onclick = () => { amOpen = false; ameliApply(); };
  $('.am-recap-btn', el).onclick = () => { amRecap = !amRecap; ameliApply(); };
  $('.am-recap', el).addEventListener('click', e => {
    const g = e.target.closest('[data-go]'); if (!g) return;
    amRecap = false; const h = g.dataset.go;
    if (h === amKey()) ameliApply(); else nav(h);   // la fenêtre reste ouverte, sur la note de la page choisie
  });
  // Récap : chaque note est modifiable sur place (enregistrée à chaque frappe, comme dans la fenêtre d'une page)
  $('.am-recap', el).addEventListener('input', e => {
    const t = e.target.closest('.am-rc-text'); if (!t) return;
    const v = Rich.read(t), k = t.dataset.key;
    amSave(k, v.text, v.html);
    amShownKey = null;   // la note de la page courante est rechargée au retour sur « Page »
    if (k === amKey()) el.classList.toggle('has', !!v.text.trim());
  });
  $('.am-text', el).addEventListener('input', e => {
    const v = Rich.read(e.target);
    amSave(amShownKey || amKey(), v.text, v.html);
    el.classList.toggle('has', !!v.text.trim());
  });
  return el;
}
/** Titre lisible de la page courante (affiché en tête de la fenêtre). */
function ameliPageLabel() {
  if (amKey() === '#/menu' || amKey() === '#/') return 'Accueil';
  const h = $('#view-title').cloneNode(true); $$('.vt-tgl', h).forEach(x => x.remove());
  const t = (h.textContent || '').replace(/✏️/g, '').replace(/\s+/g, ' ').trim();
  return t || amKey();
}
const AM_ROOTS = { mdp: 'Mes mots de passe', menu: 'Accueil', classeurs: 'Classeurs', memos: 'Mémos', biblio: 'Bibliothèque', reglages: 'Préférences', calendrier: 'Calendrier' };
/** Pages de la 1.1.7 qui n'existent plus ici (notes reprises par un import). */
const AM_OLD = { journee: 'Journées', afaire: 'À faire', checklists: 'Listes' };
/** Libellé + rang de classement d'une clé de page (pour le récap). */
function amDescribe(key) {
  const p = key.replace(/^#\/?/, '').split('/').filter(Boolean), r = p[0] || 'menu';
  const safe = f => { try { return f(); } catch (e) { return ''; } };
  if (r === 'menu') return { label: 'Accueil', rank: 0 };
  if (r === 'memos' && p[1] === 'type') return { label: 'Mémos · ' + (safe(() => TYPE_META[p[2]].label) || p[2] || ''), rank: 2 };
  if (r === 'memos' && p[1] === 'modele') return { label: '📑 Note type', rank: 3 };
  if (r === 'classeur') return { label: (p[1] === TAGBOX ? '#️⃣' : p[1] === VOCBOX ? '🎙️' : safe(() => iconText(binderById(p[1]))) || '📁') + ' ' + (p[1] === UNFILED ? 'Non classé' : p[1] === TAGBOX ? 'Classeur de #' : p[1] === VOCBOX ? 'Vocaux' : safe(() => binderPath(binderById(p[1]))) || 'Classeur supprimé'), rank: 1 };
  if (r === 'note') { const n = safe(() => noteById(p[1])); return { label: n ? TYPE_META[n.type].icon + ' ' + noteTitle(n) : '📝 Mémo supprimé', rank: 4 }; }
  if (r === 'tag') return { label: '# ' + (p[1] || ''), rank: 6 };
  if (AM_ROOTS[r]) return { label: AM_ROOTS[r], rank: r === 'memos' || r === 'classeurs' ? 1 : r === 'biblio' ? 5 : 7 };
  if (AM_OLD[r]) return { label: `Ancienne appli · ${AM_OLD[r]}${p.length > 1 ? ' (' + p.slice(1).join('/') + ')' : ''}`, rank: 8 };
  return { label: key, rank: 9 };
}
/** Toutes les pages ayant une note Améliorations, classées. */
function ameliList() {
  const notes = amNotes(), html = amHtmls();
  return Object.keys(notes).filter(k => typeof notes[k] === 'string' && notes[k].trim()).map(k => {
    const d = amDescribe(k); return { key: k, text: notes[k], html: html[k], ...d };
  }).sort((a, b) => a.rank - b.rank || String(a.sort || a.label).localeCompare(String(b.sort || b.label), 'fr'));
}
function ameliRecapHtml(list) {
  if (!list.length) return '<p class="am-empty">Aucune note Améliorations pour le moment.</p>';
  return list.map(x => `<section class="am-rc"><button type="button" class="am-rc-h" data-go="${esc(x.key)}">${esc(x.label)}<span aria-hidden="true">›</span></button><div class="rte am-rc-text" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="true" data-key="${esc(x.key)}" data-ph="Note vide">${Rich.content(x.html, x.text)}</div></section>`).join('');
}
/** Tout le récap en texte brut (bouton « Copier »). */
const ameliRecapText = () => ameliList().map(x => `## ${x.label}\n${x.text}`).join('\n\n');
/** Affiche / masque la languette et la fenêtre ; recharge le texte quand la page a changé. */
function ameliApply() {
  const el = ameliEl();
  el.hidden = !amOn;
  if (!amOn) return;
  const key = amKey(), ta = $('.am-text', el);
  if (key !== amShownKey) {
    amShownKey = key;
    ta.innerHTML = Rich.content(amHtmls()[key], amNotes()[key] || '');
    ta.classList.toggle('is-empty', !ta.textContent.trim());
  }
  el.classList.toggle('has', !!(amNotes()[key] || '').trim());
  el.classList.toggle('open', amOpen);
  el.classList.toggle('recap', amRecap);
  $('.am-tab', el).setAttribute('aria-expanded', String(amOpen));
  $('.am-recap-btn', el).setAttribute('aria-pressed', String(amRecap));
  $('.am-recap-btn', el).textContent = amRecap ? '✎ Page' : '📋 Récap';
  const rc = $('.am-recap', el);
  rc.hidden = !amRecap; ta.hidden = amRecap;
  if (amRecap) {
    const list = ameliList();
    $('.am-title', el).textContent = `Récap des améliorations (${list.length})`;
    rc.innerHTML = ameliRecapHtml(list) + (list.length ? '<button type="button" class="am-copy">Copier tout</button>' : '');
    const cp = $('.am-copy', rc); if (cp) cp.onclick = () => copyText(ameliRecapText(), 'Récap copié');
  } else $('.am-title', el).textContent = ameliPageLabel();
}
/* Export / import JSON : notes Améliorations (par page, texte + mise en forme) et état de l'interrupteur.
 *  - `only` (export d'une sélection) : liste de clés d'export de la Bibliothèque (n:id) → seules les notes de ces pages. */
function ameliExport(only) {
  const all = amNotes(), allHtml = amHtmls(), notes = {}, html = {};
  for (const [k, v] of Object.entries(all)) {
    if (typeof v !== 'string' || !v.trim()) continue;
    if (only) {
      const m = k.match(/^#\/note\/(.+)$/), id = m && m[1];
      if (!id || !only.includes('n:' + id)) continue;
    }
    notes[k] = v;
    if (typeof allHtml[k] === 'string' && Core.richOK(allHtml[k], v)) html[k] = allHtml[k];
  }
  return { on: amOn, notes, ...(Object.keys(html).length ? { html } : {}) };
}
/** Import : `merge` garde les notes locales ; si une page a déjà une note différente, la note importée est ajoutée à la suite. */
function ameliImport(a, merge) {
  if (!a || typeof a !== 'object') return;
  const cur = merge ? amNotes() : {}, curH = merge ? amHtmls() : {};
  const inc = a.notes && typeof a.notes === 'object' ? a.notes : {}, incH = a.html && typeof a.html === 'object' ? a.html : {};
  for (const [k, v] of Object.entries(inc)) {
    if (typeof k !== 'string' || typeof v !== 'string' || !v.trim()) continue;
    const ih = typeof incH[k] === 'string' ? Core.cleanHtml(incH[k]) : '', old = cur[k];
    if (!old || !old.trim()) { cur[k] = v; if (ih && Core.richOK(ih, v)) curH[k] = ih; else delete curH[k]; }
    else if (old !== v && !old.endsWith('\n\n' + v)) {
      const o = old.replace(/\s+$/, ''), text = o + '\n\n' + v;
      const oh = curH[k], hasRich = (oh && Core.richOK(oh, old)) || (ih && Core.richOK(ih, v));
      const html = hasRich ? Rich.content(oh, old) + '<br><br>' + Rich.content(ih, v) : '';
      cur[k] = text;
      if (html && Core.richOK(html, text)) curH[k] = html; else delete curH[k];
    }
  }
  amStore.set(AM_NOTES_KEY, JSON.stringify(cur)); amStore.set(AM_HTML_KEY, JSON.stringify(curH));
  if (a.on === true && !amOn) { amOn = true; amStore.set(AM_ON_KEY, '1'); }
  else if (!merge && a.on === false && amOn) { amOn = false; amOpen = false; amStore.del(AM_ON_KEY); }
  amShownKey = null; ameliApply();
  $$('.menu-amelio').forEach(b => { b.classList.toggle('on', amOn); b.setAttribute('aria-pressed', String(amOn)); });
}
// Changement de page : on enregistre déjà à chaque frappe ; on ne fait que charger le texte de la nouvelle page (après son rendu).
window.addEventListener('hashchange', () => { amRecap = false; setTimeout(ameliApply, 0); });
ameliApply();
