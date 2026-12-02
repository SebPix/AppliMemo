/* Améliorations : bloc-notes latéral, propre à chaque page de l'appli.
 *  - Activé / désactivé par le bouton « Améliorations » de la page d'accueil (MENU), à droite de « ＋ Créer ».
 *  - Activé : une languette verticale (80 % de la hauteur) reste visible sur toutes les pages, sans exception.
 *    Un clic la déploie de gauche à droite en une large fenêtre de texte ; ✕ (ou un nouveau clic sur la languette) la rétracte.
 *  - Le texte est mémorisé par page (clé = adresse de la page, ex. #/journee/2026-11-11) : en changeant de page, on change de texte.
 *  - Texte mis en forme (gras, puces, couleurs… : barre propre à la fenêtre, voir Rich.mountBar) : texte brut dans AM_NOTES_KEY, html nettoyé dans AM_HTML_KEY.
 *  - Bouton « Récap » de l'en-tête : liste TOUTES les notes Améliorations, classées par page ; un clic sur une page y mène.
 *  - Stockage : localStorage de cet appareil (non synchronisé) ; inclus dans les exports JSON (voir ameliExport / ameliImport). */
'use strict';
const AM_ON_KEY = 'applimemo.amelio.on', AM_NOTES_KEY = 'applimemo.amelio.notes', AM_HTML_KEY = 'applimemo.amelio.html';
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
const amKey = () => { try { return decodeURIComponent(location.hash || '#/menu'); } catch (e) { return location.hash || '#/menu'; } };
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
  Rich.mountBar($('.am-fmt', el), $('.am-pop', el), 'applimemo.amelio.fmt.rows');
  $('.am-tab', el).onclick = () => { amOpen = !amOpen; ameliApply(); if (amOpen && !amRecap) $('.am-text', el).focus(); };
  $('.am-off', el).onclick = () => { if (amOn) ameliToggle(); };   // ampoule : désactive « Améliorations » (se réactive depuis l'accueil)
  $('.am-close', el).onclick = () => { amOpen = false; ameliApply(); };
  $('.am-recap-btn', el).onclick = () => { amRecap = !amRecap; ameliApply(); };
  $('.am-recap', el).addEventListener('click', e => {
    const g = e.target.closest('[data-go]'); if (!g) return;
    amRecap = false; const h = g.dataset.go;
    if (h === amKey()) ameliApply(); else nav(h);   // la fenêtre reste ouverte, sur la note de la page choisie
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
  const t = ($('#view-title') && $('#view-title').innerText || '').replace(/✏️/g, '').replace(/\s+/g, ' ').trim();
  return t || amKey();
}
const AM_ROOTS = { menu: 'Accueil', journee: 'Journées', afaire: 'À faire', checklists: 'Check-listes', memos: 'Mémos', biblio: 'Bibliothèque', quick: 'Accès rapide', reglages: 'Préférences' };
/** Libellé + rang de classement d'une clé de page (pour le récap). */
function amDescribe(key) {
  const p = key.replace(/^#\/?/, '').split('/').filter(Boolean), r = p[0] || 'menu';
  const safe = f => { try { return f(); } catch (e) { return ''; } };
  if (r === 'menu') return { label: 'Accueil', rank: 0 };
  if (r === 'journee' && /^\d{4}-\d{2}-\d{2}$/.test(p[1] || '')) return { label: '📅 ' + new Date(p[1] + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), rank: 3, sort: p[1] };
  if (r === 'journee' && p[1] === 'planning') return { label: '📅 ' + safe(planName), rank: 2 };
  if (r === 'journee' && p[1] === 'type') return { label: '📅 Journées types', rank: 2 };
  if (r === 'afaire' && p[1] === 'tout') return { label: '👁️ À faire · Toutes', rank: 4 };
  if (r === 'afaire' && p[1] === 'theme') return { label: '👁️ À faire · ' + p.slice(2).join('/'), rank: 4 };
  if (r === 'checklists' && p[1] === 'type') return { label: '☑️ Check-liste type', rank: 5 };
  if (r === 'memos' && p[1] === 'type') return { label: '📝 Mémos · ' + (safe(() => TYPE_META[p[2]].label) || p[2] || ''), rank: 6 };
  if (r === 'note') { const n = safe(() => noteById(p[1])); return { label: n ? safe(() => noteIcon(n)) + ' ' + safe(() => noteTitle(n)) : '📝 Mémo supprimé', rank: 7 }; }
  if (r === 'tag') return { label: '# ' + (p[1] || ''), rank: 9 };
  if (AM_ROOTS[r]) return { label: AM_ROOTS[r], rank: r === 'journee' ? 1 : r === 'afaire' ? 4 : r === 'checklists' ? 5 : r === 'memos' ? 6 : r === 'reglages' ? 10 : 8 };
  return { label: key, rank: 11 };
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
  return list.map(x => `<section class="am-rc"><button type="button" class="am-rc-h" data-go="${esc(x.key)}">${esc(x.label)}<span aria-hidden="true">›</span></button>${Rich.view(x.html, x.text)}</section>`).join('');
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
  rc.hidden = !amRecap; $('.am-fmtwrap', el).hidden = amRecap; ta.hidden = amRecap;
  if (amRecap) {
    const list = ameliList();
    $('.am-title', el).textContent = `Récap des améliorations (${list.length})`;
    rc.innerHTML = ameliRecapHtml(list) + (list.length ? '<button type="button" class="am-copy">Copier tout</button>' : '');
    const cp = $('.am-copy', rc); if (cp) cp.onclick = () => copyText(ameliRecapText(), 'Récap copié');
  } else $('.am-title', el).textContent = ameliPageLabel();
}
/* Export / import JSON : notes Améliorations (par page, texte + mise en forme) et état de l'interrupteur.
 *  - `only` (export d'une sélection) : liste de clés d'export de la Bibliothèque (d:AAAA-MM-JJ, n:id) → seules les notes de ces pages. */
function ameliExport(only) {
  const all = amNotes(), allHtml = amHtmls(), notes = {}, html = {};
  for (const [k, v] of Object.entries(all)) {
    if (typeof v !== 'string' || !v.trim()) continue;
    if (only) {
      const m = k.match(/^#\/(?:journee|note|liste|todo)\/(.+)$/), id = m && m[1];
      if (!id || !only.some(x => x === 'd:' + id || x === 'n:' + id)) continue;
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
